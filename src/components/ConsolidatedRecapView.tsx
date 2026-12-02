import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import type {
  CityLedgerEntry,
  DailyRevenue,
  ExpenseEntry,
  InspectionItem,
  LogisticsDeductionEntry,
  OperationalIssue,
  PeriodFilter,
  QualityAssuranceEntry,
  SatisfactionEntry,
  StaffKpiEvaluation,
  WorkingPlanItem,
} from '../types/erp';
import {
  DAY_NAMES_MON_SUN,
  INSPECTION_PRIORITIES,
  INSPECTION_PRIORITY_META,
  ISSUE_CATEGORIES,
  STAFF_ROLES,
} from '../types/erp';
import {
  downloadCSV,
  formatDateID,
  formatIDR,
  formatMonthYearID,
  formatNumber,
  formatPercent,
  formatScore,
  getDayNameMonSun,
  getInspectionDeadlineInfo,
  getRatioAssessment,
  getScoreAssessment,
  matchesRecordFilter,
} from '../utils/formatters';

interface ConsolidatedRecapViewProps {
  revenues: DailyRevenue[];
  expenses: ExpenseEntry[];
  qualityAssurances: QualityAssuranceEntry[];
  logisticsDeductions: LogisticsDeductionEntry[];
  cityLedgers: CityLedgerEntry[];
  satisfactions: SatisfactionEntry[];
  staffKpis: StaffKpiEvaluation[];
  issues: OperationalIssue[];
  inspections: InspectionItem[];
  workingPlans: WorkingPlanItem[];
  filter: PeriodFilter;
}

type RecapTab =
  | 'all'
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
  | 'consolidated';

const RECAP_TABS: Array<{ id: RecapTab; label: string }> = [
  { id: 'all', label: 'Semua Fitur' },
  { id: 'revenue', label: '1. Daily Revenue' },
  { id: 'expenses', label: '2. Chemical & ATK' },
  { id: 'logistics-deductions', label: '3. Potongan Logistik' },
  { id: 'city-ledger', label: '4. City Ledger' },
  { id: 'quality-assurance', label: '5. Quality Assurance' },
  { id: 'satisfaction', label: '6. Satisfaction' },
  { id: 'issues', label: '7. Operational Issue' },
  { id: 'inspections', label: '8. Inspeksi' },
  { id: 'working-plan', label: '9. Working Plan' },
  { id: 'staff-kpi', label: '10. Staff & KPI' },
  { id: 'consolidated', label: '11. Konsolidasi' },
];

export function ConsolidatedRecapView({
  revenues,
  expenses,
  qualityAssurances,
  logisticsDeductions,
  cityLedgers,
  satisfactions,
  staffKpis,
  issues,
  inspections,
  workingPlans,
  filter,
}: ConsolidatedRecapViewProps) {
  const [grouping, setGrouping] = useState<'daily' | 'monthly'>('daily');
  const [activeTab, setActiveTab] = useState<RecapTab>('all');

  const periodRevenues = useMemo(
    () => revenues.filter((r) => matchesRecordFilter(r.date, r.outlet, filter)),
    [revenues, filter]
  );
  const periodExpenses = useMemo(
    () => expenses.filter((e) => matchesRecordFilter(e.date, e.outlet, filter)),
    [expenses, filter]
  );
  const periodQas = useMemo(
    () => qualityAssurances.filter((q) => matchesRecordFilter(q.date, q.outlet, filter)),
    [qualityAssurances, filter]
  );
  const periodDeductions = useMemo(
    () => logisticsDeductions.filter((d) => matchesRecordFilter(d.date, d.outlet, filter)),
    [logisticsDeductions, filter]
  );
  const periodCityLedgers = useMemo(
    () => cityLedgers.filter((c) => matchesRecordFilter(c.date, c.outlet, filter)),
    [cityLedgers, filter]
  );
  const periodSatisfactions = useMemo(
    () => satisfactions.filter((s) => matchesRecordFilter(s.date, s.outlet, filter)),
    [satisfactions, filter]
  );
  const periodStaffKpis = useMemo(
    () => staffKpis.filter((k) => matchesRecordFilter(k.date, k.outlet, filter)),
    [staffKpis, filter]
  );
  const periodIssues = useMemo(
    () => issues.filter((i) => matchesRecordFilter(i.date, i.outlet, filter)),
    [issues, filter]
  );
  const periodInspections = useMemo(
    () => inspections.filter((i) => matchesRecordFilter(i.inputDate, i.outlet, filter)),
    [inspections, filter]
  );
  const periodWorkingPlans = useMemo(
    () => workingPlans.filter((w) => matchesRecordFilter(w.date, w.outlet, filter)),
    [workingPlans, filter]
  );

  // 1. Daily Revenue Recap
  const revenueRecap = useMemo(() => {
    const map = new Map<
      string,
      { key: string; count: number; revenue: number; cover: number; discount: number }
    >();
    for (const r of periodRevenues) {
      const key = grouping === 'daily' ? r.date : r.date.slice(0, 7);
      const curr = map.get(key) ?? { key, count: 0, revenue: 0, cover: 0, discount: 0 };
      curr.count += 1;
      curr.revenue += r.revenue;
      curr.cover += r.cover;
      curr.discount += r.discount;
      map.set(key, curr);
    }
    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }, [periodRevenues, grouping]);

  // 3. Logistics Deduction Recap vs Revenue
  const deductionRecap = useMemo(() => {
    const map = new Map<
      string,
      { key: string; count: number; amount: number; revenue: number }
    >();
    const ensure = (key: string) => {
      let row = map.get(key);
      if (!row) {
        row = { key, count: 0, amount: 0, revenue: 0 };
        map.set(key, row);
      }
      return row;
    };
    for (const d of periodDeductions) {
      const key = grouping === 'daily' ? d.date : d.date.slice(0, 7);
      const row = ensure(key);
      row.count += 1;
      row.amount += d.amount;
    }
    for (const r of periodRevenues) {
      const key = grouping === 'daily' ? r.date : r.date.slice(0, 7);
      ensure(key).revenue += r.revenue;
    }
    return Array.from(map.values())
      .filter((r) => r.count > 0)
      .map((r) => ({
        ...r,
        ratio: r.revenue > 0 ? (r.amount / r.revenue) * 100 : null,
      }))
      .sort((a, b) => b.key.localeCompare(a.key));
  }, [periodDeductions, periodRevenues, grouping]);

  // 4. City Ledger Recap
  const cityLedgerRecap = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        count: number;
        total: number;
        openAmount: number;
        partialAmount: number;
        paidAmount: number;
      }
    >();
    for (const c of periodCityLedgers) {
      const key = grouping === 'daily' ? c.date : c.date.slice(0, 7);
      const curr = map.get(key) ?? {
        key,
        count: 0,
        total: 0,
        openAmount: 0,
        partialAmount: 0,
        paidAmount: 0,
      };
      curr.count += 1;
      curr.total += c.amount;
      if (c.status === 'Open') curr.openAmount += c.amount;
      if (c.status === 'Sebagian') curr.partialAmount += c.amount;
      if (c.status === 'Lunas') curr.paidAmount += c.amount;
      map.set(key, curr);
    }
    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }, [periodCityLedgers, grouping]);

  // 5. Quality Assurance Recap
  const qaRecap = useMemo(() => {
    const map = new Map<
      string,
      { key: string; count: number; sum: number; min: number; max: number }
    >();
    for (const q of periodQas) {
      const key = grouping === 'daily' ? q.date : q.date.slice(0, 7);
      const curr = map.get(key);
      if (!curr) {
        map.set(key, { key, count: 1, sum: q.score, min: q.score, max: q.score });
      } else {
        curr.count += 1;
        curr.sum += q.score;
        curr.min = Math.min(curr.min, q.score);
        curr.max = Math.max(curr.max, q.score);
      }
    }
    return Array.from(map.values())
      .map((r) => ({ ...r, avg: r.sum / r.count }))
      .sort((a, b) => b.key.localeCompare(a.key));
  }, [periodQas, grouping]);

  // 6. Satisfaction Recap (weighted by respondents)
  const satisfactionRecap = useMemo(() => {
    const map = new Map<
      string,
      { key: string; count: number; respondents: number; weightedSum: number; rawSum: number }
    >();
    for (const s of periodSatisfactions) {
      const key = grouping === 'daily' ? s.date : s.date.slice(0, 7);
      const curr = map.get(key) ?? {
        key,
        count: 0,
        respondents: 0,
        weightedSum: 0,
        rawSum: 0,
      };
      const resp = s.respondents || 0;
      curr.count += 1;
      curr.respondents += resp;
      curr.weightedSum += s.score * resp;
      curr.rawSum += s.score;
      map.set(key, curr);
    }
    return Array.from(map.values())
      .map((r) => ({
        ...r,
        avg: r.respondents > 0 ? r.weightedSum / r.respondents : r.rawSum / r.count,
      }))
      .sort((a, b) => b.key.localeCompare(a.key));
  }, [periodSatisfactions, grouping]);

  // 10. Staff KPI Recap (per Staff + per Jabatan)
  const staffKpiByPerson = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        staffName: string;
        staffRole: string;
        outlet: string;
        count: number;
        sosSum: number;
        pkSum: number;
        prepSum: number;
        closingSum: number;
        kpiSum: number;
      }
    >();
    for (const k of periodStaffKpis) {
      const key = `${k.outlet}__${k.staffId || k.staffName}__${k.staffRole}`;
      const curr = map.get(key) ?? {
        key,
        staffName: k.staffName,
        staffRole: k.staffRole,
        outlet: k.outlet,
        count: 0,
        sosSum: 0,
        pkSum: 0,
        prepSum: 0,
        closingSum: 0,
        kpiSum: 0,
      };
      curr.count += 1;
      curr.sosSum += k.implementasiSos;
      curr.pkSum += k.productKnowledge;
      curr.prepSum += k.preparation;
      curr.closingSum += k.closingSection;
      curr.kpiSum += k.kpiScore;
      map.set(key, curr);
    }
    return Array.from(map.values())
      .map((r) => ({
        ...r,
        avgSos: r.sosSum / r.count,
        avgPk: r.pkSum / r.count,
        avgPrep: r.prepSum / r.count,
        avgClosing: r.closingSum / r.count,
        avgKpi: r.kpiSum / r.count,
      }))
      .sort((a, b) => b.avgKpi - a.avgKpi);
  }, [periodStaffKpis]);

  const staffKpiByRole = useMemo(() => {
    return STAFF_ROLES.map((role) => {
      const items = periodStaffKpis.filter((k) => k.staffRole === role);
      const count = items.length;
      return {
        role,
        count,
        avgSos: count > 0 ? items.reduce((s, i) => s + i.implementasiSos, 0) / count : null,
        avgPk: count > 0 ? items.reduce((s, i) => s + i.productKnowledge, 0) / count : null,
        avgPrep: count > 0 ? items.reduce((s, i) => s + i.preparation, 0) / count : null,
        avgClosing: count > 0 ? items.reduce((s, i) => s + i.closingSection, 0) / count : null,
        avgKpi: count > 0 ? items.reduce((s, i) => s + i.kpiScore, 0) / count : null,
      };
    });
  }, [periodStaffKpis]);

  // 2 & 11. Consolidated Cross-Feature Recap
  const consolidatedRows = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        revenue: number;
        cover: number;
        discount: number;
        atkOutlet: number;
        atkYm: number;
        chemOutlet: number;
        chemYm: number;
        deductionAmount: number;
        cityLedgerAmount: number;
        qaSum: number;
        qaCount: number;
        satWeightedSum: number;
        satRespondents: number;
        satRawSum: number;
        satCount: number;
        kpiSum: number;
        kpiCount: number;
        issueCount: number;
        inspectionCount: number;
        workingPlanCount: number;
      }
    >();

    const ensure = (key: string) => {
      let row = map.get(key);
      if (!row) {
        row = {
          key,
          revenue: 0,
          cover: 0,
          discount: 0,
          atkOutlet: 0,
          atkYm: 0,
          chemOutlet: 0,
          chemYm: 0,
          deductionAmount: 0,
          cityLedgerAmount: 0,
          qaSum: 0,
          qaCount: 0,
          satWeightedSum: 0,
          satRespondents: 0,
          satRawSum: 0,
          satCount: 0,
          kpiSum: 0,
          kpiCount: 0,
          issueCount: 0,
          inspectionCount: 0,
          workingPlanCount: 0,
        };
        map.set(key, row);
      }
      return row;
    };

    for (const r of periodRevenues) {
      const key = grouping === 'daily' ? r.date : r.date.slice(0, 7);
      const row = ensure(key);
      row.revenue += r.revenue;
      row.cover += r.cover;
      row.discount += r.discount;
    }

    for (const e of periodExpenses) {
      const key = grouping === 'daily' ? e.date : e.date.slice(0, 7);
      const row = ensure(key);
      if (e.category === 'ATK_OUTLET') row.atkOutlet += e.amount;
      if (e.category === 'ATK_YM') row.atkYm += e.amount;
      if (e.category === 'CHEMICAL_OUTLET') row.chemOutlet += e.amount;
      if (e.category === 'CHEMICAL_YM') row.chemYm += e.amount;
    }

    for (const d of periodDeductions) {
      const key = grouping === 'daily' ? d.date : d.date.slice(0, 7);
      ensure(key).deductionAmount += d.amount;
    }

    for (const c of periodCityLedgers) {
      const key = grouping === 'daily' ? c.date : c.date.slice(0, 7);
      ensure(key).cityLedgerAmount += c.amount;
    }

    for (const q of periodQas) {
      const key = grouping === 'daily' ? q.date : q.date.slice(0, 7);
      const row = ensure(key);
      row.qaSum += q.score;
      row.qaCount += 1;
    }

    for (const s of periodSatisfactions) {
      const key = grouping === 'daily' ? s.date : s.date.slice(0, 7);
      const row = ensure(key);
      row.satWeightedSum += s.score * (s.respondents || 0);
      row.satRespondents += s.respondents || 0;
      row.satRawSum += s.score;
      row.satCount += 1;
    }

    for (const k of periodStaffKpis) {
      const key = grouping === 'daily' ? k.date : k.date.slice(0, 7);
      const row = ensure(key);
      row.kpiSum += k.kpiScore;
      row.kpiCount += 1;
    }

    for (const iss of periodIssues) {
      const key = grouping === 'daily' ? iss.date : iss.date.slice(0, 7);
      ensure(key).issueCount += 1;
    }

    for (const insp of periodInspections) {
      const key = grouping === 'daily' ? insp.inputDate : insp.inputDate.slice(0, 7);
      ensure(key).inspectionCount += 1;
    }

    for (const wp of periodWorkingPlans) {
      const key = grouping === 'daily' ? wp.date : wp.date.slice(0, 7);
      ensure(key).workingPlanCount += 1;
    }

    return Array.from(map.values())
      .map((row) => {
        const totalExpense =
          row.atkOutlet + row.atkYm + row.chemOutlet + row.chemYm;
        const ratio = row.revenue > 0 ? (totalExpense / row.revenue) * 100 : null;
        const avgQa = row.qaCount > 0 ? row.qaSum / row.qaCount : null;
        const avgSat =
          row.satRespondents > 0
            ? row.satWeightedSum / row.satRespondents
            : row.satCount > 0
            ? row.satRawSum / row.satCount
            : null;
        const avgKpi = row.kpiCount > 0 ? row.kpiSum / row.kpiCount : null;
        return { ...row, totalExpense, ratio, avgQa, avgSat, avgKpi };
      })
      .sort((a, b) => b.key.localeCompare(a.key));
  }, [
    periodRevenues,
    periodExpenses,
    periodDeductions,
    periodCityLedgers,
    periodQas,
    periodSatisfactions,
    periodStaffKpis,
    periodIssues,
    periodInspections,
    periodWorkingPlans,
    grouping,
  ]);

  // 7. Operational Issue Recap
  const issueRecap = useMemo(() => {
    return ISSUE_CATEGORIES.map((cat) => {
      const items = periodIssues.filter((i) => i.category === cat);
      const open = items.filter((i) => i.status === 'Open').length;
      const inProgress = items.filter((i) => i.status === 'In Progress').length;
      const resolved = items.filter((i) => i.status === 'Resolved').length;
      return {
        category: cat,
        open,
        inProgress,
        resolved,
        total: items.length,
        completionRate: items.length > 0 ? (resolved / items.length) * 100 : null,
      };
    });
  }, [periodIssues]);

  // 8. Inspection Recap
  const inspectionRecap = useMemo(() => {
    return INSPECTION_PRIORITIES.map((priority) => {
      const items = periodInspections.filter((i) => i.priority === priority);
      const open = items.filter((i) => i.status === 'Open').length;
      const inProgress = items.filter((i) => i.status === 'In Progress').length;
      const complete = items.filter((i) => i.status === 'Complete').length;
      const overdue = items.filter((i) => getInspectionDeadlineInfo(i).isOverdue).length;
      return {
        priority,
        meta: INSPECTION_PRIORITY_META[priority],
        open,
        inProgress,
        complete,
        overdue,
        total: items.length,
      };
    });
  }, [periodInspections]);

  // 9. Working Plan Recap (Senin - Minggu)
  const workingPlanRecap = useMemo(() => {
    return DAY_NAMES_MON_SUN.map((dayName) => {
      const items = periodWorkingPlans.filter((w) => getDayNameMonSun(w.date) === dayName);
      const planned = items.filter((w) => w.status === 'Planned').length;
      const inProgress = items.filter((w) => w.status === 'In Progress').length;
      const done = items.filter((w) => w.status === 'Done').length;
      const delayed = items.filter((w) => w.status === 'Tertunda').length;
      const total = items.length;
      return {
        dayName,
        planned,
        inProgress,
        done,
        delayed,
        total,
        rate: total > 0 ? (done / total) * 100 : null,
      };
    });
  }, [periodWorkingPlans]);

  const grandTotal = useMemo(() => {
    const t = consolidatedRows.reduce(
      (acc, r) => ({
        revenue: acc.revenue + r.revenue,
        cover: acc.cover + r.cover,
        discount: acc.discount + r.discount,
        atkOutlet: acc.atkOutlet + r.atkOutlet,
        atkYm: acc.atkYm + r.atkYm,
        chemOutlet: acc.chemOutlet + r.chemOutlet,
        chemYm: acc.chemYm + r.chemYm,
        totalExpense: acc.totalExpense + r.totalExpense,
        deductionAmount: acc.deductionAmount + r.deductionAmount,
        cityLedgerAmount: acc.cityLedgerAmount + r.cityLedgerAmount,
        qaSum: acc.qaSum + r.qaSum,
        qaCount: acc.qaCount + r.qaCount,
        satWeightedSum: acc.satWeightedSum + r.satWeightedSum,
        satRespondents: acc.satRespondents + r.satRespondents,
        satRawSum: acc.satRawSum + r.satRawSum,
        satCount: acc.satCount + r.satCount,
        kpiSum: acc.kpiSum + r.kpiSum,
        kpiCount: acc.kpiCount + r.kpiCount,
        issueCount: acc.issueCount + r.issueCount,
        inspectionCount: acc.inspectionCount + r.inspectionCount,
        workingPlanCount: acc.workingPlanCount + r.workingPlanCount,
      }),
      {
        revenue: 0,
        cover: 0,
        discount: 0,
        atkOutlet: 0,
        atkYm: 0,
        chemOutlet: 0,
        chemYm: 0,
        totalExpense: 0,
        deductionAmount: 0,
        cityLedgerAmount: 0,
        qaSum: 0,
        qaCount: 0,
        satWeightedSum: 0,
        satRespondents: 0,
        satRawSum: 0,
        satCount: 0,
        kpiSum: 0,
        kpiCount: 0,
        issueCount: 0,
        inspectionCount: 0,
        workingPlanCount: 0,
      }
    );
    return {
      ...t,
      ratio: t.revenue > 0 ? (t.totalExpense / t.revenue) * 100 : null,
      deductionRatio: t.revenue > 0 ? (t.deductionAmount / t.revenue) * 100 : null,
      discountRate: t.revenue > 0 ? (t.discount / t.revenue) * 100 : null,
      avgCheck: t.cover > 0 ? t.revenue / t.cover : 0,
      avgQa: t.qaCount > 0 ? t.qaSum / t.qaCount : null,
      avgSat:
        t.satRespondents > 0
          ? t.satWeightedSum / t.satRespondents
          : t.satCount > 0
          ? t.satRawSum / t.satCount
          : null,
      avgKpi: t.kpiCount > 0 ? t.kpiSum / t.kpiCount : null,
    };
  }, [consolidatedRows]);

  const handleExportConsolidated = () => {
    const headers = [
      'Periode',
      'Revenue (IDR)',
      'Cover (Pax)',
      'Discount (IDR)',
      'ATK Outlet - Petty Cash (IDR)',
      'ATK YM - RO (IDR)',
      'Chemical Outlet - Petty Cash (IDR)',
      'Chemical YM - RO (IDR)',
      'Total Expense (IDR)',
      'Ratio Expense / Revenue (%)',
      'Potongan Logistik (IDR)',
      'City Ledger (IDR)',
      'Rata-rata QA',
      'Rata-rata Satisfaction (%)',
      'Rata-rata KPI Staff',
      'Operational Issue',
      'Temuan Inspeksi',
      'Agenda Working Plan',
    ];
    const data = consolidatedRows.map((r) => [
      grouping === 'daily' ? r.key : formatMonthYearID(r.key),
      r.revenue,
      r.cover,
      r.discount,
      r.atkOutlet,
      r.atkYm,
      r.chemOutlet,
      r.chemYm,
      r.totalExpense,
      r.ratio !== null ? r.ratio.toFixed(2) : 'N/A',
      r.deductionAmount,
      r.cityLedgerAmount,
      r.avgQa !== null ? r.avgQa.toFixed(1) : 'N/A',
      r.avgSat !== null ? r.avgSat.toFixed(1) : 'N/A',
      r.avgKpi !== null ? r.avgKpi.toFixed(1) : 'N/A',
      r.issueCount,
      r.inspectionCount,
      r.workingPlanCount,
    ]);
    downloadCSV(`rekapan-terpadu-semua-fitur-${grouping}.csv`, headers, data);
  };

  const overallAssessment = getRatioAssessment(grandTotal.ratio);
  const showSection = (tab: RecapTab) => activeTab === 'all' || activeTab === tab;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Rekap Laporan Masing-Masing Fitur
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Tabel rekapan terstruktur untuk Daily Revenue, Chemical & ATK, Potongan Logistik, City Ledger, QA, Satisfaction, Issue, Inspeksi, Working Plan, Staff KPI, dan Konsolidasi.
          </p>
        </div>
        <div className="no-print flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 inline-flex items-center gap-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak Laporan
          </button>
          <button
            type="button"
            onClick={handleExportConsolidated}
            className="px-4 py-2 inline-flex items-center gap-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Konsolidasi CSV
          </button>
        </div>
      </div>

      {/* Tab Navigation & Grouping Controls */}
      <div className="no-print bg-white border border-slate-200 rounded-lg p-3 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
          {RECAP_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center p-1 bg-slate-100 rounded-md self-start xl:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setGrouping('daily')}
            className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              grouping === 'daily'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Rekap Harian
          </button>
          <button
            type="button"
            onClick={() => setGrouping('monthly')}
            className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              grouping === 'monthly'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Rekap Bulanan
          </button>
        </div>
      </div>

      {/* 1. TABEL REKAPAN DAILY REVENUE */}
      {showSection('revenue') && (
        <section className="bg-white border border-slate-200 border-t-2 border-t-emerald-600 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-emerald-50/50 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                1. Tabel Rekapan Laporan Daily Revenue
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Rekapitulasi Revenue, Cover, Discount, dan rata-rata belanja tamu per periode.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                downloadCSV(
                  `rekapan-daily-revenue-${grouping}.csv`,
                  ['Periode', 'Entri', 'Revenue', 'Cover', 'Discount', '% Discount', 'Avg/Cover'],
                  revenueRecap.map((r) => [
                    grouping === 'daily' ? r.key : formatMonthYearID(r.key),
                    r.count,
                    r.revenue,
                    r.cover,
                    r.discount,
                    r.revenue > 0 ? ((r.discount / r.revenue) * 100).toFixed(2) : '0.00',
                    r.cover > 0 ? Math.round(r.revenue / r.cover) : 0,
                  ])
                )
              }
              className="no-print px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 bg-white border border-emerald-200 rounded-md hover:bg-emerald-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              CSV Revenue
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4 whitespace-nowrap">Periode</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Entri</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Revenue</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Cover</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Discount</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">% Discount</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Avg / Cover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {revenueRecap.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 px-4 text-center text-sm text-slate-500">
                      Belum ada data Daily Revenue pada filter ini.
                    </td>
                  </tr>
                ) : (
                  revenueRecap.map((r) => (
                    <tr key={r.key} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {grouping === 'daily' ? formatDateID(r.key) : formatMonthYearID(r.key)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {r.count}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                        {formatIDR(r.revenue)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatNumber(r.cover)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatIDR(r.discount)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {formatPercent(r.revenue > 0 ? (r.discount / r.revenue) * 100 : null)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {formatIDR(r.cover > 0 ? r.revenue / r.cover : 0)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {revenueRecap.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                    <td className="py-3 px-4">Total Daily Revenue</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {periodRevenues.length}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                      {formatIDR(grandTotal.revenue)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatNumber(grandTotal.cover)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatIDR(grandTotal.discount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatPercent(grandTotal.discountRate)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatIDR(grandTotal.avgCheck)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      )}

      {/* 2. TABEL REKAPAN CHEMICAL & ATK VS REVENUE */}
      {showSection('expenses') && (
        <section className="bg-white border border-slate-200 border-t-2 border-t-blue-600 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-blue-50/50 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                2. Tabel Rekapan Laporan Chemical & ATK vs Revenue
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Menampilkan rincian ATK & Chemical (Petty Cash Outlet & RO YM) dengan Revenue untuk menghitung Ratio Expense.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                downloadCSV(
                  `rekapan-chemical-atk-${grouping}.csv`,
                  [
                    'Periode',
                    'Revenue',
                    'ATK Outlet (Petty Cash)',
                    'ATK YM (RO)',
                    'Chem Outlet (Petty Cash)',
                    'Chem YM (RO)',
                    'Total Expense',
                    'Ratio Exp/Rev (%)',
                  ],
                  consolidatedRows.map((r) => [
                    grouping === 'daily' ? r.key : formatMonthYearID(r.key),
                    r.revenue,
                    r.atkOutlet,
                    r.atkYm,
                    r.chemOutlet,
                    r.chemYm,
                    r.totalExpense,
                    r.ratio !== null ? r.ratio.toFixed(2) : 'N/A',
                  ])
                )
              }
              className="no-print px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-blue-800 bg-white border border-blue-200 rounded-md hover:bg-blue-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              CSV Chemical & ATK
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4 whitespace-nowrap">Periode</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Revenue</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">ATK Outlet (PC)</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">ATK YM (RO)</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Chem Outlet (PC)</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Chem YM (RO)</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Total Expense</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Ratio Exp / Rev</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {consolidatedRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 px-4 text-center text-sm text-slate-500">
                      Belum ada data Chemical & ATK pada filter ini.
                    </td>
                  </tr>
                ) : (
                  consolidatedRows.map((r) => {
                    const assess = getRatioAssessment(r.ratio);
                    return (
                      <tr key={r.key} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                          {grouping === 'daily' ? formatDateID(r.key) : formatMonthYearID(r.key)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 font-medium whitespace-nowrap">
                          {formatIDR(r.revenue)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatIDR(r.atkOutlet)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatIDR(r.atkYm)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatIDR(r.chemOutlet)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatIDR(r.chemYm)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-blue-700 whitespace-nowrap">
                          {formatIDR(r.totalExpense)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <span className="font-mono tabular-nums font-semibold text-slate-900">
                            {formatPercent(r.ratio)}
                          </span>
                          <span className={`ml-1.5 text-xs ${assess.toneClass}`}>
                            {assess.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {consolidatedRows.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                    <td className="py-3 px-4">Total Chemical & ATK</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                      {formatIDR(grandTotal.revenue)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatIDR(grandTotal.atkOutlet)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatIDR(grandTotal.atkYm)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatIDR(grandTotal.chemOutlet)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatIDR(grandTotal.chemYm)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-blue-700">
                      {formatIDR(grandTotal.totalExpense)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <span className="font-mono tabular-nums">{formatPercent(grandTotal.ratio)}</span>
                      <span className={`ml-1.5 text-xs ${overallAssessment.toneClass}`}>
                        {overallAssessment.label}
                      </span>
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      )}

      {/* 3 & 4: POTONGAN LOGISTIK + CITY LEDGER */}
      {(showSection('logistics-deductions') || showSection('city-ledger')) && (
        <div
          className={`grid grid-cols-1 ${
            showSection('logistics-deductions') && showSection('city-ledger')
              ? 'xl:grid-cols-2'
              : ''
          } gap-6`}
        >
          {showSection('logistics-deductions') && (
            <section className="bg-white border border-slate-200 border-t-2 border-t-orange-600 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-orange-50/50 flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    3. Tabel Rekapan Potongan Logistik
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Rekap nilai potongan logistik per periode beserta rasio terhadap Revenue.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCSV(
                      `rekapan-potongan-logistik-${grouping}.csv`,
                      ['Periode', 'Entri', 'Nilai Potongan', 'Revenue', 'Rasio vs Revenue (%)'],
                      deductionRecap.map((r) => [
                        grouping === 'daily' ? r.key : formatMonthYearID(r.key),
                        r.count,
                        r.amount,
                        r.revenue,
                        r.ratio !== null ? r.ratio.toFixed(2) : 'N/A',
                      ])
                    )
                  }
                  className="no-print px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-orange-800 bg-white border border-orange-200 rounded-md hover:bg-orange-50 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV Logistik
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      <th className="py-2.5 px-4">Periode</th>
                      <th className="py-2.5 px-4 text-right">Entri</th>
                      <th className="py-2.5 px-4 text-right">Potongan</th>
                      <th className="py-2.5 px-4 text-right">Revenue</th>
                      <th className="py-2.5 px-4 text-right">% vs Rev</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {deductionRecap.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 px-4 text-center text-sm text-slate-500">
                          Belum ada data Potongan Logistik pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      deductionRecap.map((r) => (
                        <tr key={r.key} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                            {grouping === 'daily' ? formatDateID(r.key) : formatMonthYearID(r.key)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                            {r.count}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-orange-700 whitespace-nowrap">
                            {formatIDR(r.amount)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                            {formatIDR(r.revenue)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                            {formatPercent(r.ratio)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {deductionRecap.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                        <td className="py-3 px-4">Total Potongan</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {periodDeductions.length}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-orange-700">
                          {formatIDR(grandTotal.deductionAmount)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                          {formatIDR(grandTotal.revenue)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {formatPercent(grandTotal.deductionRatio)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </section>
          )}

          {showSection('city-ledger') && (
            <section className="bg-white border border-slate-200 border-t-2 border-t-indigo-600 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-indigo-50/50 flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    4. Tabel Rekapan City Ledger
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Rekap piutang corporate per periode dengan status Open, Sebagian, dan Lunas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCSV(
                      `rekapan-city-ledger-${grouping}.csv`,
                      ['Periode', 'Invoice', 'Open', 'Sebagian', 'Lunas', 'Total'],
                      cityLedgerRecap.map((r) => [
                        grouping === 'daily' ? r.key : formatMonthYearID(r.key),
                        r.count,
                        r.openAmount,
                        r.partialAmount,
                        r.paidAmount,
                        r.total,
                      ])
                    )
                  }
                  className="no-print px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-indigo-800 bg-white border border-indigo-200 rounded-md hover:bg-indigo-50 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV City Ledger
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      <th className="py-2.5 px-4">Periode</th>
                      <th className="py-2.5 px-4 text-right">Inv</th>
                      <th className="py-2.5 px-4 text-right">Open</th>
                      <th className="py-2.5 px-4 text-right">Sebagian</th>
                      <th className="py-2.5 px-4 text-right">Lunas</th>
                      <th className="py-2.5 px-4 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {cityLedgerRecap.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 px-4 text-center text-sm text-slate-500">
                          Belum ada data City Ledger pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      cityLedgerRecap.map((r) => (
                        <tr key={r.key} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                            {grouping === 'daily' ? formatDateID(r.key) : formatMonthYearID(r.key)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                            {r.count}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-700 whitespace-nowrap">
                            {formatIDR(r.openAmount)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700 whitespace-nowrap">
                            {formatIDR(r.partialAmount)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                            {formatIDR(r.paidAmount)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-indigo-700 whitespace-nowrap">
                            {formatIDR(r.total)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {cityLedgerRecap.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                        <td className="py-3 px-4">Total City Ledger</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {periodCityLedgers.length}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">
                          {formatIDR(
                            periodCityLedgers
                              .filter((c) => c.status === 'Open')
                              .reduce((s, c) => s + c.amount, 0)
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700">
                          {formatIDR(
                            periodCityLedgers
                              .filter((c) => c.status === 'Sebagian')
                              .reduce((s, c) => s + c.amount, 0)
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                          {formatIDR(
                            periodCityLedgers
                              .filter((c) => c.status === 'Lunas')
                              .reduce((s, c) => s + c.amount, 0)
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-indigo-700">
                          {formatIDR(grandTotal.cityLedgerAmount)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* 5 & 6: QUALITY ASSURANCE + SATISFACTION */}
      {(showSection('quality-assurance') || showSection('satisfaction')) && (
        <div
          className={`grid grid-cols-1 ${
            showSection('quality-assurance') && showSection('satisfaction')
              ? 'xl:grid-cols-2'
              : ''
          } gap-6`}
        >
          {showSection('quality-assurance') && (
            <section className="bg-white border border-slate-200 border-t-2 border-t-teal-600 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-teal-50/50 flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    5. Tabel Rekapan Nilai Quality Assurance
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Rata-rata, skor terendah, dan skor tertinggi audit Quality Assurance per periode.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCSV(
                      `rekapan-quality-assurance-${grouping}.csv`,
                      ['Periode', 'Jumlah Audit', 'Rata-rata Skor', 'Min', 'Maks', 'Predikat'],
                      qaRecap.map((r) => [
                        grouping === 'daily' ? r.key : formatMonthYearID(r.key),
                        r.count,
                        r.avg.toFixed(1),
                        r.min.toFixed(1),
                        r.max.toFixed(1),
                        getScoreAssessment(r.avg).label,
                      ])
                    )
                  }
                  className="no-print px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-teal-800 bg-white border border-teal-200 rounded-md hover:bg-teal-50 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV QA
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      <th className="py-2.5 px-4">Periode</th>
                      <th className="py-2.5 px-4 text-right">Audit</th>
                      <th className="py-2.5 px-4 text-right">Rata-rata</th>
                      <th className="py-2.5 px-4 text-right">Min</th>
                      <th className="py-2.5 px-4 text-right">Maks</th>
                      <th className="py-2.5 px-4">Predikat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {qaRecap.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 px-4 text-center text-sm text-slate-500">
                          Belum ada data Quality Assurance pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      qaRecap.map((r) => {
                        const assess = getScoreAssessment(r.avg);
                        return (
                          <tr key={r.key} className="hover:bg-slate-50">
                            <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                              {grouping === 'daily' ? formatDateID(r.key) : formatMonthYearID(r.key)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                              {r.count}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-teal-700">
                              {formatScore(r.avg, 1)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                              {formatScore(r.min, 1)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                              {formatScore(r.max, 1)}
                            </td>
                            <td className={`py-2.5 px-4 text-xs font-semibold ${assess.toneClass}`}>
                              {assess.label}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {qaRecap.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                        <td className="py-3 px-4">Rata-rata QA</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {periodQas.length}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-teal-700">
                          {formatScore(grandTotal.avgQa, 1)}
                        </td>
                        <td colSpan={3} className="py-3 px-4 text-xs font-semibold">
                          <span className={getScoreAssessment(grandTotal.avgQa).toneClass}>
                            {getScoreAssessment(grandTotal.avgQa).label}
                          </span>
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </section>
          )}

          {showSection('satisfaction') && (
            <section className="bg-white border border-slate-200 border-t-2 border-t-pink-600 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-pink-50/50 flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    6. Tabel Rekapan Customer Satisfaction
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Rata-rata tertimbang skor kepuasan tamu berdasarkan jumlah responden per periode.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCSV(
                      `rekapan-satisfaction-${grouping}.csv`,
                      ['Periode', 'Entri', 'Responden', 'Skor Satisfaction (%)', 'Predikat'],
                      satisfactionRecap.map((r) => [
                        grouping === 'daily' ? r.key : formatMonthYearID(r.key),
                        r.count,
                        r.respondents,
                        r.avg.toFixed(1),
                        getScoreAssessment(r.avg).label,
                      ])
                    )
                  }
                  className="no-print px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-pink-800 bg-white border border-pink-200 rounded-md hover:bg-pink-50 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV Satisfaction
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      <th className="py-2.5 px-4">Periode</th>
                      <th className="py-2.5 px-4 text-right">Entri</th>
                      <th className="py-2.5 px-4 text-right">Responden</th>
                      <th className="py-2.5 px-4 text-right">Rata-rata</th>
                      <th className="py-2.5 px-4">Predikat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {satisfactionRecap.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 px-4 text-center text-sm text-slate-500">
                          Belum ada data Satisfaction pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      satisfactionRecap.map((r) => {
                        const assess = getScoreAssessment(r.avg);
                        return (
                          <tr key={r.key} className="hover:bg-slate-50">
                            <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                              {grouping === 'daily' ? formatDateID(r.key) : formatMonthYearID(r.key)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                              {r.count}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                              {formatNumber(r.respondents)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-pink-700">
                              {formatScore(r.avg, 1)}%
                            </td>
                            <td className={`py-2.5 px-4 text-xs font-semibold ${assess.toneClass}`}>
                              {assess.label}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {satisfactionRecap.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                        <td className="py-3 px-4">Total Satisfaction</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {periodSatisfactions.length}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {formatNumber(grandTotal.satRespondents)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-pink-700">
                          {grandTotal.avgSat !== null ? `${formatScore(grandTotal.avgSat, 1)}%` : '—'}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold">
                          <span className={getScoreAssessment(grandTotal.avgSat).toneClass}>
                            {getScoreAssessment(grandTotal.avgSat).label}
                          </span>
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* 7 & 8: OPERATIONAL ISSUE + INSPEKSI */}
      {(showSection('issues') || showSection('inspections')) && (
        <div
          className={`grid grid-cols-1 ${
            showSection('issues') && showSection('inspections') ? 'xl:grid-cols-2' : ''
          } gap-6`}
        >
          {showSection('issues') && (
            <section className="bg-white border border-slate-200 border-t-2 border-t-amber-500 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-amber-50/50 flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    7. Tabel Rekapan Laporan Operational Issue
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Rekap External, Guest Comment, dan Google Review Issue.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCSV(
                      'rekapan-operational-issue-kategori.csv',
                      ['Kategori', 'Open', 'In Progress', 'Resolved', 'Total', '% Selesai'],
                      issueRecap.map((r) => [
                        r.category,
                        r.open,
                        r.inProgress,
                        r.resolved,
                        r.total,
                        r.completionRate !== null ? r.completionRate.toFixed(1) : '0.0',
                      ])
                    )
                  }
                  className="no-print px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 bg-white border border-amber-200 rounded-md hover:bg-amber-50 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV Issue
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      <th className="py-2.5 px-4">Kategori Issue</th>
                      <th className="py-2.5 px-4 text-right">Open</th>
                      <th className="py-2.5 px-4 text-right">Proses</th>
                      <th className="py-2.5 px-4 text-right">Resolved</th>
                      <th className="py-2.5 px-4 text-right">Total</th>
                      <th className="py-2.5 px-4 text-right">% Selesai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {issueRecap.map((r) => (
                      <tr key={r.category} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-medium text-slate-900">{r.category}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-700">
                          {r.open}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700">
                          {r.inProgress}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                          {r.resolved}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {r.total}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatPercent(r.completionRate, 1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                      <td className="py-3 px-4">Total Issue</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">
                        {periodIssues.filter((i) => i.status === 'Open').length}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700">
                        {periodIssues.filter((i) => i.status === 'In Progress').length}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                        {periodIssues.filter((i) => i.status === 'Resolved').length}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {periodIssues.length}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatPercent(
                          periodIssues.length > 0
                            ? (periodIssues.filter((i) => i.status === 'Resolved').length /
                                periodIssues.length) *
                                100
                            : null,
                          1
                        )}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}

          {showSection('inspections') && (
            <section className="bg-white border border-slate-200 border-t-2 border-t-violet-600 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-violet-50/50 flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    8. Tabel Rekapan Laporan Inspeksi
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Rekap Urgent (3 Hari), Critical (1 Minggu), dan No Urgent (1 Bulan).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCSV(
                      'rekapan-inspeksi-prioritas.csv',
                      ['Prioritas', 'Batas SLA', 'Open', 'In Progress', 'Complete', 'Lewat Waktu', 'Total'],
                      inspectionRecap.map((r) => [
                        r.meta.label,
                        r.meta.slaLabel,
                        r.open,
                        r.inProgress,
                        r.complete,
                        r.overdue,
                        r.total,
                      ])
                    )
                  }
                  className="no-print px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-violet-800 bg-white border border-violet-200 rounded-md hover:bg-violet-50 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV Inspeksi
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      <th className="py-2.5 px-4">Prioritas</th>
                      <th className="py-2.5 px-4 text-right">Open</th>
                      <th className="py-2.5 px-4 text-right">Proses</th>
                      <th className="py-2.5 px-4 text-right">Complete</th>
                      <th className="py-2.5 px-4 text-right">Terlambat</th>
                      <th className="py-2.5 px-4 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {inspectionRecap.map((r) => (
                      <tr key={r.priority} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          <span className={r.meta.toneClass}>{r.meta.label}</span>
                          <span className="ml-1.5 text-xs text-slate-500">({r.meta.slaLabel})</span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                          {r.open}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700">
                          {r.inProgress}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 font-medium">
                          {r.complete}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-700 font-semibold">
                          {r.overdue}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {r.total}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                      <td className="py-3 px-4">Total Inspeksi</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {periodInspections.filter((i) => i.status === 'Open').length}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700">
                        {periodInspections.filter((i) => i.status === 'In Progress').length}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                        {periodInspections.filter((i) => i.status === 'Complete').length}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">
                        {
                          periodInspections.filter(
                            (i) => getInspectionDeadlineInfo(i).isOverdue
                          ).length
                        }
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {periodInspections.length}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* 9. TABEL REKAPAN WORKING PLAN (SENIN - MINGGU) */}
      {showSection('working-plan') && (
        <section className="bg-white border border-slate-200 border-t-2 border-t-cyan-600 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-cyan-50/50 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                9. Tabel Rekapan Laporan Working Plan (Senin – Minggu)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Rekap agenda kerja mingguan dan statusnya dari hari Senin sampai Minggu.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                downloadCSV(
                  'rekapan-working-plan-senin-minggu.csv',
                  ['Hari', 'Planned', 'In Progress', 'Done', 'Tertunda', 'Total', '% Done'],
                  workingPlanRecap.map((r) => [
                    r.dayName,
                    r.planned,
                    r.inProgress,
                    r.done,
                    r.delayed,
                    r.total,
                    r.rate !== null ? r.rate.toFixed(1) : '0.0',
                  ])
                )
              }
              className="no-print px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-cyan-800 bg-white border border-cyan-200 rounded-md hover:bg-cyan-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              CSV Working Plan
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4">Hari (Senin–Minggu)</th>
                  <th className="py-2.5 px-4 text-right">Planned</th>
                  <th className="py-2.5 px-4 text-right">In Progress</th>
                  <th className="py-2.5 px-4 text-right">Done</th>
                  <th className="py-2.5 px-4 text-right">Tertunda</th>
                  <th className="py-2.5 px-4 text-right">Total Agenda</th>
                  <th className="py-2.5 px-4 text-right">% Done</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {workingPlanRecap.map((r) => (
                  <tr key={r.dayName} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{r.dayName}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {r.planned}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-blue-700">
                      {r.inProgress}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 font-medium">
                      {r.done}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-700">
                      {r.delayed}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {r.total}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatPercent(r.rate, 1)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                  <td className="py-3 px-4">Total Working Plan</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {periodWorkingPlans.filter((w) => w.status === 'Planned').length}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-blue-700">
                    {periodWorkingPlans.filter((w) => w.status === 'In Progress').length}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                    {periodWorkingPlans.filter((w) => w.status === 'Done').length}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">
                    {periodWorkingPlans.filter((w) => w.status === 'Tertunda').length}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {periodWorkingPlans.length}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatPercent(
                      periodWorkingPlans.length > 0
                        ? (periodWorkingPlans.filter((w) => w.status === 'Done').length /
                            periodWorkingPlans.length) *
                            100
                        : null,
                      1
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {/* 10. TABEL REKAPAN POINT NILAI STAFF & KPI */}
      {showSection('staff-kpi') && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 border-t-2 border-t-lime-600 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-lime-50/50 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  10A. Tabel Rekapan Point Nilai & KPI per Staff
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Akumulasi rata-rata Implementasi SOS, Product Knowledge, Preparation, Closing Section, dan Skor KPI Akhir per staff.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  downloadCSV(
                    'rekapan-kpi-per-staff.csv',
                    [
                      'Outlet',
                      'Nama Staff',
                      'Jabatan',
                      'Evaluasi',
                      'Implementasi SOS',
                      'Product Knowledge',
                      'Preparation',
                      'Closing Section',
                      'Skor KPI',
                      'Predikat',
                    ],
                    staffKpiByPerson.map((r) => [
                      r.outlet,
                      r.staffName,
                      r.staffRole,
                      r.count,
                      r.avgSos.toFixed(1),
                      r.avgPk.toFixed(1),
                      r.avgPrep.toFixed(1),
                      r.avgClosing.toFixed(1),
                      r.avgKpi.toFixed(1),
                      getScoreAssessment(r.avgKpi).label,
                    ])
                  )
                }
                className="no-print px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-lime-800 bg-white border border-lime-200 rounded-md hover:bg-lime-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                CSV KPI Staff
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-2.5 px-4 whitespace-nowrap">Outlet</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Nama Staff</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Jabatan</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Eval</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Impl. SOS</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Prod. Knowledge</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Preparation</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Closing Sec.</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Skor KPI</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Predikat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {staffKpiByPerson.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-8 px-4 text-center text-sm text-slate-500">
                        Belum ada data Point Nilai KPI Staff pada filter ini.
                      </td>
                    </tr>
                  ) : (
                    staffKpiByPerson.map((r) => {
                      const assess = getScoreAssessment(r.avgKpi);
                      return (
                        <tr key={r.key} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                            {r.outlet}
                          </td>
                          <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                            {r.staffName}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                            {r.staffRole}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                            {r.count}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                            {formatScore(r.avgSos, 1)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                            {formatScore(r.avgPk, 1)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                            {formatScore(r.avgPrep, 1)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                            {formatScore(r.avgClosing, 1)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-lime-700">
                            {formatScore(r.avgKpi, 1)}
                          </td>
                          <td className={`py-2.5 px-4 text-xs font-semibold whitespace-nowrap ${assess.toneClass}`}>
                            {assess.label}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="bg-white border border-slate-200 border-t-2 border-t-lime-500 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-semibold text-slate-900">
                10B. Tabel Rekapan KPI per Jabatan Staff
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Perbandingan skor rata-rata seluruh posisi: Restaurant Manager, Supervisor, Captain, Cashier, Greeter, Checker, dan Server.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-2.5 px-4">Jabatan</th>
                    <th className="py-2.5 px-4 text-right">Eval</th>
                    <th className="py-2.5 px-4 text-right">Impl. SOS</th>
                    <th className="py-2.5 px-4 text-right">Prod. Knowledge</th>
                    <th className="py-2.5 px-4 text-right">Preparation</th>
                    <th className="py-2.5 px-4 text-right">Closing Section</th>
                    <th className="py-2.5 px-4 text-right">Rata-rata KPI</th>
                    <th className="py-2.5 px-4">Predikat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {staffKpiByRole.map((r) => {
                    const assess = getScoreAssessment(r.avgKpi);
                    return (
                      <tr key={r.role} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                          {r.role}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                          {r.count}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatScore(r.avgSos, 1)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatScore(r.avgPk, 1)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatScore(r.avgPrep, 1)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatScore(r.avgClosing, 1)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-lime-700">
                          {formatScore(r.avgKpi, 1)}
                        </td>
                        <td className={`py-2.5 px-4 text-xs font-semibold whitespace-nowrap ${assess.toneClass}`}>
                          {assess.label}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* 11. TABEL KONSOLIDASI LINTAS FITUR */}
      {showSection('consolidated') && (
        <section className="bg-white border border-slate-200 border-t-2 border-t-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
            <h3 className="text-sm font-semibold text-slate-900">
              11. Tabel Konsolidasi Lintas Fitur ERP
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ringkasan terpadu transaksi keuangan, rasio biaya, potongan logistik, city ledger, skor QA, satisfaction, KPI staff, issue, inspeksi, dan working plan per periode.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4 whitespace-nowrap">Periode</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Revenue</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Expense (Ratio)</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Pot. Logistik</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">City Ledger</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">QA</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Satisf.</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">KPI Staff</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Issue / Insp / Plan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {consolidatedRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 px-4 text-center text-sm text-slate-500">
                      Tidak ada data konsolidasi pada filter periode ini.
                    </td>
                  </tr>
                ) : (
                  consolidatedRows.map((r) => {
                    const assess = getRatioAssessment(r.ratio);
                    return (
                      <tr key={r.key} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                          {grouping === 'daily' ? formatDateID(r.key) : formatMonthYearID(r.key)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-emerald-700 whitespace-nowrap">
                          {formatIDR(r.revenue)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <span className="font-mono tabular-nums font-medium text-blue-700">
                            {formatIDR(r.totalExpense)}
                          </span>
                          <span className={`ml-1.5 text-xs font-mono tabular-nums ${assess.toneClass}`}>
                            ({formatPercent(r.ratio)})
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-orange-700 whitespace-nowrap">
                          {formatIDR(r.deductionAmount)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-indigo-700 whitespace-nowrap">
                          {formatIDR(r.cityLedgerAmount)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-teal-700 whitespace-nowrap">
                          {formatScore(r.avgQa, 1)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-pink-700 whitespace-nowrap">
                          {r.avgSat !== null ? `${formatScore(r.avgSat, 1)}%` : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-lime-700 whitespace-nowrap">
                          {formatScore(r.avgKpi, 1)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {r.issueCount} / {r.inspectionCount} / {r.workingPlanCount}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {consolidatedRows.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                    <td className="py-3 px-4">Grand Total / Avg</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                      {formatIDR(grandTotal.revenue)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <span className="font-mono tabular-nums text-blue-700">
                        {formatIDR(grandTotal.totalExpense)}
                      </span>
                      <span className={`ml-1.5 text-xs font-mono tabular-nums ${overallAssessment.toneClass}`}>
                        ({formatPercent(grandTotal.ratio)})
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-orange-700">
                      {formatIDR(grandTotal.deductionAmount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-indigo-700">
                      {formatIDR(grandTotal.cityLedgerAmount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-teal-700">
                      {formatScore(grandTotal.avgQa, 1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-pink-700">
                      {grandTotal.avgSat !== null ? `${formatScore(grandTotal.avgSat, 1)}%` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-lime-700">
                      {formatScore(grandTotal.avgKpi, 1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                      {grandTotal.issueCount} / {grandTotal.inspectionCount} / {grandTotal.workingPlanCount}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

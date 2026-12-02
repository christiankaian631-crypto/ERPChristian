import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import type {
  CityLedgerEntry,
  DailyRevenue,
  ExpenseEntry,
  InspectionItem,
  LogisticsDeductionEntry,
  NavSection,
  OperationalIssue,
  PeriodFilter,
  QualityAssuranceEntry,
  SatisfactionEntry,
  StaffKpiEvaluation,
  StaffMember,
  WorkingPlanItem,
} from '../types/erp';
import {
  formatDateID,
  formatIDR,
  formatNumber,
  formatPercent,
  formatScore,
  getInspectionDeadlineInfo,
  getRatioAssessment,
  getScoreAssessment,
  matchesOutletFilter,
  matchesRecordFilter,
} from '../utils/formatters';

interface OverviewViewProps {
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
  filter: PeriodFilter;
  onNavigate: (section: NavSection) => void;
  onOpenOverduePopup: () => void;
}

export function OverviewView({
  revenues,
  expenses,
  qualityAssurances,
  logisticsDeductions,
  cityLedgers,
  satisfactions,
  staff,
  staffKpis,
  issues,
  inspections,
  workingPlans,
  filter,
  onNavigate,
  onOpenOverduePopup,
}: OverviewViewProps) {
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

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
  const outletStaff = useMemo(
    () => staff.filter((s) => matchesOutletFilter(s.outlet, filter.outlet)),
    [staff, filter.outlet]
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

  const metrics = useMemo(() => {
    const totalRevenue = periodRevenues.reduce((s, r) => s + r.revenue, 0);
    const totalCover = periodRevenues.reduce((s, r) => s + r.cover, 0);
    const totalDiscount = periodRevenues.reduce((s, r) => s + r.discount, 0);

    const totalExpense = periodExpenses.reduce((s, e) => s + e.amount, 0);
    const pettyCash = periodExpenses
      .filter((e) => e.paymentMethod === 'Petty Cash')
      .reduce((s, e) => s + e.amount, 0);

    const ratio = totalRevenue > 0 ? (totalExpense / totalRevenue) * 100 : null;
    const avgQa =
      periodQas.length > 0
        ? periodQas.reduce((s, q) => s + q.score, 0) / periodQas.length
        : null;
    const totalDeduction = periodDeductions.reduce((s, d) => s + d.amount, 0);
    const deductionRatio =
      totalRevenue > 0 ? (totalDeduction / totalRevenue) * 100 : null;

    const totalCityLedger = periodCityLedgers.reduce((s, c) => s + c.amount, 0);
    const openCityLedgers = periodCityLedgers.filter((c) => c.status !== 'Lunas');
    const openCityLedgerAmount = openCityLedgers.reduce((s, c) => s + c.amount, 0);

    const totalRespondents = periodSatisfactions.reduce(
      (s, item) => s + (item.respondents || 0),
      0
    );
    const avgSatisfaction =
      totalRespondents > 0
        ? periodSatisfactions.reduce(
            (s, item) => s + item.score * (item.respondents || 0),
            0
          ) / totalRespondents
        : periodSatisfactions.length > 0
        ? periodSatisfactions.reduce((s, item) => s + item.score, 0) /
          periodSatisfactions.length
        : null;

    const activeStaffCount = outletStaff.filter((s) => s.status === 'Aktif').length;
    const avgStaffKpi =
      periodStaffKpis.length > 0
        ? periodStaffKpis.reduce((s, k) => s + k.kpiScore, 0) / periodStaffKpis.length
        : null;

    const openIssues = periodIssues.filter((i) => i.status !== 'Resolved').length;
    const overdueInspections = periodInspections.filter(
      (i) => getInspectionDeadlineInfo(i).isOverdue
    ).length;
    const completeInspections = periodInspections.filter(
      (i) => i.status === 'Complete'
    ).length;
    const totalPlans = periodWorkingPlans.length;
    const donePlans = periodWorkingPlans.filter((w) => w.status === 'Done').length;

    return {
      totalRevenue,
      totalCover,
      totalDiscount,
      avgCheck: totalCover > 0 ? totalRevenue / totalCover : 0,
      totalExpense,
      pettyCash,
      ratio,
      avgQa,
      qaCount: periodQas.length,
      totalDeduction,
      deductionRatio,
      deductionCount: periodDeductions.length,
      totalCityLedger,
      openCityLedgerAmount,
      openCityLedgerCount: openCityLedgers.length,
      avgSatisfaction,
      totalRespondents,
      activeStaffCount,
      totalStaffCount: outletStaff.length,
      avgStaffKpi,
      kpiEvalCount: periodStaffKpis.length,
      totalIssues: periodIssues.length,
      openIssues,
      totalInspections: periodInspections.length,
      overdueInspections,
      completeInspections,
      totalPlans,
      donePlans,
    };
  }, [
    periodRevenues,
    periodExpenses,
    periodQas,
    periodDeductions,
    periodCityLedgers,
    periodSatisfactions,
    outletStaff,
    periodStaffKpis,
    periodIssues,
    periodInspections,
    periodWorkingPlans,
  ]);

  const dailySeries = useMemo(() => {
    const map = new Map<
      string,
      {
        date: string;
        revenue: number;
        cover: number;
        discount: number;
        atkOutlet: number;
        atkYm: number;
        chemOutlet: number;
        chemYm: number;
        totalExpense: number;
      }
    >();

    const ensure = (date: string) => {
      let row = map.get(date);
      if (!row) {
        row = {
          date,
          revenue: 0,
          cover: 0,
          discount: 0,
          atkOutlet: 0,
          atkYm: 0,
          chemOutlet: 0,
          chemYm: 0,
          totalExpense: 0,
        };
        map.set(date, row);
      }
      return row;
    };

    for (const r of periodRevenues) {
      const row = ensure(r.date);
      row.revenue += r.revenue;
      row.cover += r.cover;
      row.discount += r.discount;
    }

    for (const e of periodExpenses) {
      const row = ensure(e.date);
      if (e.category === 'ATK_OUTLET') row.atkOutlet += e.amount;
      if (e.category === 'ATK_YM') row.atkYm += e.amount;
      if (e.category === 'CHEMICAL_OUTLET') row.chemOutlet += e.amount;
      if (e.category === 'CHEMICAL_YM') row.chemYm += e.amount;
      row.totalExpense += e.amount;
    }

    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [periodRevenues, periodExpenses]);

  const chartSeries = dailySeries.slice(-10);
  const maxRevenue = Math.max(...chartSeries.map((d) => d.revenue), 1);
  const assessment = getRatioAssessment(metrics.ratio);
  const qaAssessment = getScoreAssessment(metrics.avgQa);
  const satAssessment = getScoreAssessment(metrics.avgSatisfaction);
  const kpiAssessment = getScoreAssessment(metrics.avgStaffKpi);
  const hoveredItem = chartSeries.find((d) => d.date === hoveredDate) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Ringkasan Eksekutif Outlet
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Ikhtisar Daily Revenue, Chemical & ATK, Potongan Logistik, City Ledger, QA, Satisfaction, KPI Staff, dan SLA Inspeksi.
          </p>
        </div>
        {metrics.overdueInspections > 0 && (
          <button
            type="button"
            onClick={onOpenOverduePopup}
            className="px-3.5 py-2 inline-flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            {metrics.overdueInspections} Inspeksi Melewati Waktu
          </button>
        )}
      </div>

      {/* Row 1: Primary Operational KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        <div
          onClick={() => onNavigate('revenue')}
          className="cursor-pointer bg-white border border-slate-200 border-t-2 border-t-emerald-600 rounded-lg p-4 hover:border-emerald-300 transition-colors"
        >
          <div className="text-xs font-medium text-emerald-700">Total Revenue & Cover</div>
          <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {formatIDR(metrics.totalRevenue)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {formatNumber(metrics.totalCover)} pax · Avg {formatIDR(metrics.avgCheck)}
          </div>
        </div>

        <div
          onClick={() => onNavigate('expenses')}
          className="cursor-pointer bg-white border border-slate-200 border-t-2 border-t-blue-600 rounded-lg p-4 hover:border-blue-300 transition-colors"
        >
          <div className="text-xs font-medium text-blue-700">Chemical & ATK · Ratio</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
              {formatPercent(metrics.ratio)}
            </span>
            <span className={`text-xs font-semibold ${assessment.toneClass}`}>
              {assessment.label}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Expense: {formatIDR(metrics.totalExpense)}
          </div>
        </div>

        <div
          onClick={() => onNavigate('issues')}
          className="cursor-pointer bg-white border border-slate-200 border-t-2 border-t-amber-500 rounded-lg p-4 hover:border-amber-300 transition-colors"
        >
          <div className="text-xs font-medium text-amber-700">Operational Issue</div>
          <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {metrics.totalIssues}{' '}
            <span className="text-sm font-sans font-normal text-slate-500">laporan</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {metrics.openIssues} aktif · {metrics.totalIssues - metrics.openIssues} selesai
          </div>
        </div>

        <div
          onClick={() => onNavigate('inspections')}
          className="cursor-pointer bg-white border border-slate-200 border-t-2 border-t-violet-600 rounded-lg p-4 hover:border-violet-300 transition-colors"
        >
          <div className="text-xs font-medium text-violet-700">Inspeksi Outlet</div>
          <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {metrics.totalInspections}{' '}
            <span className="text-sm font-sans font-normal text-slate-500">temuan</span>
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums">
            <span className="text-emerald-700">{metrics.completeInspections} complete</span>
            {' · '}
            <span className={metrics.overdueInspections > 0 ? 'text-red-700 font-semibold' : 'text-slate-500'}>
              {metrics.overdueInspections} lewat
            </span>
          </div>
        </div>

        <div
          onClick={() => onNavigate('working-plan')}
          className="cursor-pointer bg-white border border-slate-200 border-t-2 border-t-cyan-600 rounded-lg p-4 hover:border-cyan-300 transition-colors"
        >
          <div className="text-xs font-medium text-cyan-700">Working Plan (Sen–Min)</div>
          <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {metrics.totalPlans}{' '}
            <span className="text-sm font-sans font-normal text-slate-500">agenda</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {metrics.donePlans} selesai · {metrics.totalPlans - metrics.donePlans} berjalan
          </div>
        </div>
      </div>

      {/* Row 2: Quality, Logistics, City Ledger, Satisfaction & Staff KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        <div
          onClick={() => onNavigate('quality-assurance')}
          className="cursor-pointer bg-white border border-slate-200 border-t-2 border-t-teal-600 rounded-lg p-4 hover:border-teal-300 transition-colors"
        >
          <div className="text-xs font-medium text-teal-700">Quality Assurance (QA)</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
              {formatScore(metrics.avgQa, 1)}
            </span>
            <span className={`text-xs font-semibold ${qaAssessment.toneClass}`}>
              {qaAssessment.label}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {metrics.qaCount} audit tercatat
          </div>
        </div>

        <div
          onClick={() => onNavigate('logistics-deductions')}
          className="cursor-pointer bg-white border border-slate-200 border-t-2 border-t-orange-600 rounded-lg p-4 hover:border-orange-300 transition-colors"
        >
          <div className="text-xs font-medium text-orange-700">Potongan Logistik</div>
          <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {formatIDR(metrics.totalDeduction)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {metrics.deductionCount} item · {formatPercent(metrics.deductionRatio)} vs Rev
          </div>
        </div>

        <div
          onClick={() => onNavigate('city-ledger')}
          className="cursor-pointer bg-white border border-slate-200 border-t-2 border-t-indigo-600 rounded-lg p-4 hover:border-indigo-300 transition-colors"
        >
          <div className="text-xs font-medium text-indigo-700">City Ledger (Belum Lunas)</div>
          <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {formatIDR(metrics.openCityLedgerAmount)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {metrics.openCityLedgerCount} tagihan aktif · Total {formatIDR(metrics.totalCityLedger)}
          </div>
        </div>

        <div
          onClick={() => onNavigate('satisfaction')}
          className="cursor-pointer bg-white border border-slate-200 border-t-2 border-t-pink-600 rounded-lg p-4 hover:border-pink-300 transition-colors"
        >
          <div className="text-xs font-medium text-pink-700">Customer Satisfaction</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
              {metrics.avgSatisfaction !== null ? `${formatScore(metrics.avgSatisfaction, 1)}%` : '—'}
            </span>
            <span className={`text-xs font-semibold ${satAssessment.toneClass}`}>
              {satAssessment.label}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {formatNumber(metrics.totalRespondents)} responden
          </div>
        </div>

        <div
          onClick={() => onNavigate('staff-kpi')}
          className="cursor-pointer bg-white border border-slate-200 border-t-2 border-t-lime-600 rounded-lg p-4 hover:border-lime-300 transition-colors"
        >
          <div className="text-xs font-medium text-lime-700">Staff & Point KPI</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
              {formatScore(metrics.avgStaffKpi, 1)}
            </span>
            <span className={`text-xs font-semibold ${kpiAssessment.toneClass}`}>
              {kpiAssessment.label}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {metrics.activeStaffCount}/{metrics.totalStaffCount} staff aktif · {metrics.kpiEvalCount} nilai KPI
          </div>
        </div>
      </div>

      {/* Chart + Quick Operational Issues */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Tren Harian Revenue & Belanja Chemical / ATK
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Perbandingan omzet harian dan biaya operasional Chemical & ATK.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-2.5 h-2.5 bg-emerald-600 rounded-xs" />
                Revenue
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-2.5 h-2.5 bg-blue-600 rounded-xs" />
                Expense (x10 skala visual)
              </span>
            </div>
          </div>

          {chartSeries.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-500">
              Belum ada data transaksi pada periode ini.
            </div>
          ) : (
            <div className="mt-4">
              <div className="h-6 text-xs text-slate-600 flex items-center justify-between mb-2">
                {hoveredItem ? (
                  <span className="font-mono tabular-nums">
                    {formatDateID(hoveredItem.date)} · Revenue:{' '}
                    <strong className="text-emerald-700">{formatIDR(hoveredItem.revenue)}</strong> ·
                    Expense:{' '}
                    <strong className="text-blue-700">{formatIDR(hoveredItem.totalExpense)}</strong> ·
                    Ratio:{' '}
                    <strong>
                      {hoveredItem.revenue > 0
                        ? formatPercent((hoveredItem.totalExpense / hoveredItem.revenue) * 100)
                        : '—'}
                    </strong>
                  </span>
                ) : (
                  <span className="text-slate-400">
                    Arahkan kursor pada batang tanggal untuk melihat rincian Revenue & Ratio Expense.
                  </span>
                )}
              </div>

              <div className="w-full overflow-x-auto">
                <div className="min-w-[460px] h-52 flex items-end gap-3 pt-4 pb-2 border-b border-slate-200">
                  {chartSeries.map((d) => {
                    const revHeightPct = Math.max(4, Math.round((d.revenue / maxRevenue) * 100));
                    const expScaledPct =
                      d.totalExpense > 0
                        ? Math.min(
                            100,
                            Math.max(6, Math.round(((d.totalExpense * 10) / maxRevenue) * 100))
                          )
                        : 0;
                    const isHover = hoveredDate === d.date;
                    return (
                      <div
                        key={d.date}
                        onMouseEnter={() => setHoveredDate(d.date)}
                        onMouseLeave={() => setHoveredDate(null)}
                        className={`flex-1 h-full flex flex-col justify-end items-center gap-1.5 rounded px-1 transition-colors ${
                          isHover ? 'bg-slate-50' : ''
                        }`}
                      >
                        <div className="w-full flex-1 flex items-end justify-center gap-1">
                          <div
                            style={{ height: `${revHeightPct}%` }}
                            className="w-4 sm:w-5 bg-emerald-600 rounded-t-xs transition-all"
                            title={`Revenue: ${formatIDR(d.revenue)}`}
                          />
                          <div
                            style={{ height: `${expScaledPct}%` }}
                            className="w-2.5 sm:w-3 bg-blue-600 rounded-t-xs transition-all"
                            title={`Expense: ${formatIDR(d.totalExpense)}`}
                          />
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {d.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Recent Operational Issues */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">
              Operational Issue Terbaru
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('issues')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              Lihat Semua
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 divide-y divide-slate-100">
            {periodIssues.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                Tidak ada issue tercatat pada periode ini.
              </div>
            ) : (
              periodIssues.slice(0, 4).map((iss) => (
                <div key={iss.id} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono tabular-nums">
                      {formatDateID(iss.date)} · {iss.category}
                    </span>
                    <span
                      className={`font-medium ${
                        iss.status === 'Resolved'
                          ? 'text-emerald-700'
                          : iss.status === 'In Progress'
                          ? 'text-amber-700'
                          : 'text-red-700'
                      }`}
                    >
                      {iss.status}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-slate-900 line-clamp-1">
                    {iss.title}
                  </div>
                  <div className="text-xs text-slate-500 line-clamp-2">
                    {iss.detailIssue}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Preview Tabel Rekapan Terkini */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Ringkasan Rekapan Revenue & Rasio Chemical / ATK
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Data terintegrasi dari modul Daily Revenue dan Chemical & ATK.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('recap')}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
          >
            Buka Rekapan Semua Fitur
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Tanggal</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Revenue</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Cover</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Discount</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">ATK (PC + RO)</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Chemical (PC + RO)</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Total Expense</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Ratio Exp / Rev</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {dailySeries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 px-4 text-center text-sm text-slate-500">
                    Belum ada data pada periode ini.
                  </td>
                </tr>
              ) : (
                [...dailySeries]
                  .reverse()
                  .slice(0, 6)
                  .map((row) => {
                    const ratio = row.revenue > 0 ? (row.totalExpense / row.revenue) * 100 : null;
                    const rowAssessment = getRatioAssessment(ratio);
                    return (
                      <tr key={row.date} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                          {formatDateID(row.date)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-emerald-700 whitespace-nowrap">
                          {formatIDR(row.revenue)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatNumber(row.cover)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatIDR(row.discount)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatIDR(row.atkOutlet + row.atkYm)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatIDR(row.chemOutlet + row.chemYm)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-blue-700 whitespace-nowrap">
                          {formatIDR(row.totalExpense)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <span className="font-mono tabular-nums font-semibold text-slate-900">
                            {formatPercent(ratio)}
                          </span>
                          <span className={`ml-2 text-xs font-medium ${rowAssessment.toneClass}`}>
                            {rowAssessment.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

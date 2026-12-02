import { useMemo, useState } from 'react';
import { Award, Download, Pencil, Plus, Trash2, UserPlus, X } from 'lucide-react';
import type {
  PeriodFilter,
  StaffKpiEvaluation,
  StaffMember,
  StaffRole,
  StaffStatus,
} from '../types/erp';
import { STAFF_ROLES, STAFF_STATUSES } from '../types/erp';
import {
  calculateKpiAverage,
  downloadCSV,
  formatDateID,
  formatScore,
  getScoreAssessment,
  getTodayIsoDate,
  matchesOutletFilter,
  matchesRecordFilter,
} from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

interface StaffKpiViewProps {
  staff: StaffMember[];
  staffKpis: StaffKpiEvaluation[];
  outlets: string[];
  filter: PeriodFilter;
  onCreateStaff: (payload: Omit<StaffMember, 'id' | 'createdAt'>) => Promise<void>;
  onUpdateStaff: (
    id: string,
    payload: Partial<Omit<StaffMember, 'id' | 'createdAt'>>
  ) => Promise<void>;
  onDeleteStaff: (id: string) => Promise<void>;
  onCreateKpi: (
    payload: Omit<StaffKpiEvaluation, 'id' | 'createdAt' | 'kpiScore'>
  ) => Promise<void>;
  onUpdateKpi: (
    id: string,
    payload: Partial<Omit<StaffKpiEvaluation, 'id' | 'createdAt' | 'kpiScore'>>
  ) => Promise<void>;
  onDeleteKpi: (id: string) => Promise<void>;
}

const EMPTY_STAFF_FORM: {
  outlet: string;
  name: string;
  role: StaffRole;
  status: StaffStatus;
  joinDate: string;
  notes: string;
} = {
  outlet: '',
  name: '',
  role: 'Server',
  status: 'Aktif',
  joinDate: getTodayIsoDate(),
  notes: '',
};

const EMPTY_KPI_FORM: {
  outlet: string;
  date: string;
  staffId: string;
  staffName: string;
  staffRole: StaffRole;
  implementasiSos: string;
  productKnowledge: string;
  preparation: string;
  closingSection: string;
  evaluator: string;
  notes: string;
} = {
  outlet: '',
  date: getTodayIsoDate(),
  staffId: '',
  staffName: '',
  staffRole: 'Server',
  implementasiSos: '',
  productKnowledge: '',
  preparation: '',
  closingSection: '',
  evaluator: '',
  notes: '',
};

export function StaffKpiView({
  staff,
  staffKpis,
  outlets,
  filter,
  onCreateStaff,
  onUpdateStaff,
  onDeleteStaff,
  onCreateKpi,
  onUpdateKpi,
  onDeleteKpi,
}: StaffKpiViewProps) {
  const [activeTab, setActiveTab] = useState<'kpi' | 'staff'>('kpi');
  const [roleFilter, setRoleFilter] = useState<'ALL' | StaffRole>('ALL');

  // Staff Master form state
  const [staffFormOpen, setStaffFormOpen] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [staffForm, setStaffForm] = useState(EMPTY_STAFF_FORM);
  const [savingStaff, setSavingStaff] = useState(false);
  const [staffError, setStaffError] = useState('');
  const [deleteStaffTarget, setDeleteStaffTarget] = useState<StaffMember | null>(null);
  const [deletingStaff, setDeletingStaff] = useState(false);

  // KPI Point form state
  const [kpiFormOpen, setKpiFormOpen] = useState(false);
  const [editingKpiId, setEditingKpiId] = useState<string | null>(null);
  const [kpiForm, setKpiForm] = useState(EMPTY_KPI_FORM);
  const [savingKpi, setSavingKpi] = useState(false);
  const [kpiError, setKpiError] = useState('');
  const [deleteKpiTarget, setDeleteKpiTarget] = useState<StaffKpiEvaluation | null>(null);
  const [deletingKpi, setDeletingKpi] = useState(false);

  const filteredStaff = useMemo(() => {
    const q = filter.search.trim().toLowerCase();
    return staff
      .filter((s) => matchesOutletFilter(s.outlet, filter.outlet))
      .filter((s) => roleFilter === 'ALL' || s.role === roleFilter)
      .filter((s) => {
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.role.toLowerCase().includes(q) ||
          s.outlet.toLowerCase().includes(q) ||
          s.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [staff, filter, roleFilter]);

  const filteredKpis = useMemo(() => {
    const q = filter.search.trim().toLowerCase();
    return staffKpis
      .filter((k) => matchesRecordFilter(k.date, k.outlet, filter))
      .filter((k) => roleFilter === 'ALL' || k.staffRole === roleFilter)
      .filter((k) => {
        if (!q) return true;
        return (
          k.staffName.toLowerCase().includes(q) ||
          k.staffRole.toLowerCase().includes(q) ||
          k.outlet.toLowerCase().includes(q) ||
          k.evaluator.toLowerCase().includes(q) ||
          k.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [staffKpis, filter, roleFilter]);

  const summary = useMemo(() => {
    const activeStaffCount = staff.filter(
      (s) => matchesOutletFilter(s.outlet, filter.outlet) && s.status === 'Aktif'
    ).length;
    if (filteredKpis.length === 0) {
      return {
        activeStaffCount,
        evalCount: 0,
        avgKpi: null as number | null,
        avgSos: null as number | null,
        avgPk: null as number | null,
        avgPrep: null as number | null,
        avgClosing: null as number | null,
      };
    }
    const n = filteredKpis.length;
    return {
      activeStaffCount,
      evalCount: n,
      avgKpi: filteredKpis.reduce((a, k) => a + k.kpiScore, 0) / n,
      avgSos: filteredKpis.reduce((a, k) => a + k.implementasiSos, 0) / n,
      avgPk: filteredKpis.reduce((a, k) => a + k.productKnowledge, 0) / n,
      avgPrep: filteredKpis.reduce((a, k) => a + k.preparation, 0) / n,
      avgClosing: filteredKpis.reduce((a, k) => a + k.closingSection, 0) / n,
    };
  }, [staff, filteredKpis, filter.outlet]);

  // Recap per Staff
  const recapByStaff = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        staffName: string;
        staffRole: StaffRole;
        outlet: string;
        count: number;
        sosSum: number;
        pkSum: number;
        prepSum: number;
        closingSum: number;
        kpiSum: number;
      }
    >();

    for (const k of filteredKpis) {
      const key = k.staffId || `${k.outlet}::${k.staffName}::${k.staffRole}`;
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
  }, [filteredKpis]);

  // Recap per Role (all 7 Jabatan)
  const recapByRole = useMemo(() => {
    return STAFF_ROLES.map((role) => {
      const roleStaffCount = staff.filter(
        (s) => matchesOutletFilter(s.outlet, filter.outlet) && s.role === role
      ).length;
      const evals = filteredKpis.filter((k) => k.staffRole === role);
      const count = evals.length;
      return {
        role,
        staffCount: roleStaffCount,
        evalCount: count,
        avgSos: count > 0 ? evals.reduce((a, e) => a + e.implementasiSos, 0) / count : null,
        avgPk: count > 0 ? evals.reduce((a, e) => a + e.productKnowledge, 0) / count : null,
        avgPrep: count > 0 ? evals.reduce((a, e) => a + e.preparation, 0) / count : null,
        avgClosing: count > 0 ? evals.reduce((a, e) => a + e.closingSection, 0) / count : null,
        avgKpi: count > 0 ? evals.reduce((a, e) => a + e.kpiScore, 0) / count : null,
      };
    });
  }, [staff, filteredKpis, filter.outlet]);

  // Selectable active staff for KPI form
  const selectableStaff = useMemo(() => {
    return staff
      .filter((s) => matchesOutletFilter(s.outlet, filter.outlet))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [staff, filter.outlet]);

  // --- Staff Master handlers ---
  const openCreateStaff = () => {
    setActiveTab('staff');
    setEditingStaffId(null);
    setStaffForm({
      ...EMPTY_STAFF_FORM,
      outlet: filter.outlet !== 'ALL' ? filter.outlet : outlets[0] ?? '',
      role: roleFilter !== 'ALL' ? roleFilter : 'Server',
    });
    setStaffError('');
    setStaffFormOpen(true);
  };

  const openEditStaff = (member: StaffMember) => {
    setActiveTab('staff');
    setEditingStaffId(member.id);
    setStaffForm({
      outlet: member.outlet,
      name: member.name,
      role: member.role,
      status: member.status,
      joinDate: member.joinDate,
      notes: member.notes,
    });
    setStaffError('');
    setStaffFormOpen(true);
  };

  const handleSubmitStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffForm.outlet.trim()) {
      setStaffError('Outlet wajib dipilih. Tambahkan outlet terlebih dahulu di Filter Bar atas.');
      return;
    }
    if (!staffForm.name.trim()) {
      setStaffError('Nama Staff wajib diisi.');
      return;
    }

    setSavingStaff(true);
    setStaffError('');
    try {
      const payload = {
        outlet: staffForm.outlet,
        name: staffForm.name.trim(),
        role: staffForm.role,
        status: staffForm.status,
        joinDate: staffForm.joinDate || getTodayIsoDate(),
        notes: staffForm.notes.trim(),
      };
      if (editingStaffId) {
        await onUpdateStaff(editingStaffId, payload);
      } else {
        await onCreateStaff(payload);
      }
      setStaffFormOpen(false);
      setEditingStaffId(null);
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Gagal menyimpan data staff.');
    } finally {
      setSavingStaff(false);
    }
  };

  const handleConfirmDeleteStaff = async () => {
    if (!deleteStaffTarget) return;
    setDeletingStaff(true);
    try {
      await onDeleteStaff(deleteStaffTarget.id);
      setDeleteStaffTarget(null);
    } finally {
      setDeletingStaff(false);
    }
  };

  // --- KPI Point handlers ---
  const openCreateKpi = (presetStaff?: StaffMember) => {
    setActiveTab('kpi');
    setEditingKpiId(null);
    const chosen = presetStaff ?? selectableStaff[0];
    setKpiForm({
      ...EMPTY_KPI_FORM,
      outlet: chosen
        ? chosen.outlet
        : filter.outlet !== 'ALL'
        ? filter.outlet
        : outlets[0] ?? '',
      date: filter.mode === 'date' ? filter.date : getTodayIsoDate(),
      staffId: chosen?.id ?? '',
      staffName: chosen?.name ?? '',
      staffRole: chosen?.role ?? (roleFilter !== 'ALL' ? roleFilter : 'Server'),
    });
    setKpiError('');
    setKpiFormOpen(true);
  };

  const openEditKpi = (item: StaffKpiEvaluation) => {
    setActiveTab('kpi');
    setEditingKpiId(item.id);
    setKpiForm({
      outlet: item.outlet,
      date: item.date,
      staffId: item.staffId,
      staffName: item.staffName,
      staffRole: item.staffRole,
      implementasiSos: String(item.implementasiSos),
      productKnowledge: String(item.productKnowledge),
      preparation: String(item.preparation),
      closingSection: String(item.closingSection),
      evaluator: item.evaluator,
      notes: item.notes,
    });
    setKpiError('');
    setKpiFormOpen(true);
  };

  const handleSelectStaffForKpi = (staffId: string) => {
    const member = staff.find((s) => s.id === staffId);
    if (member) {
      setKpiForm((prev) => ({
        ...prev,
        staffId: member.id,
        staffName: member.name,
        staffRole: member.role,
        outlet: member.outlet,
      }));
    } else {
      setKpiForm((prev) => ({ ...prev, staffId: '' }));
    }
  };

  const handleSubmitKpi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kpiForm.outlet.trim()) {
      setKpiError('Outlet wajib dipilih. Tambahkan outlet terlebih dahulu di Filter Bar atas.');
      return;
    }
    if (!kpiForm.date || !kpiForm.staffName.trim()) {
      setKpiError('Tanggal dan Nama Staff wajib diisi.');
      return;
    }
    const nums = [
      Number(kpiForm.implementasiSos),
      Number(kpiForm.productKnowledge),
      Number(kpiForm.preparation),
      Number(kpiForm.closingSection),
    ];
    if (nums.some((n) => !Number.isFinite(n) || n < 0 || n > 100)) {
      setKpiError(
        'Semua nilai point (Implementasi SOS, Product Knowledge, Preparation, Closing Section) harus 0–100.'
      );
      return;
    }

    setSavingKpi(true);
    setKpiError('');
    try {
      const payload = {
        outlet: kpiForm.outlet,
        date: kpiForm.date,
        staffId: kpiForm.staffId,
        staffName: kpiForm.staffName.trim(),
        staffRole: kpiForm.staffRole,
        implementasiSos: nums[0],
        productKnowledge: nums[1],
        preparation: nums[2],
        closingSection: nums[3],
        evaluator: kpiForm.evaluator.trim() || 'Restaurant Manager',
        notes: kpiForm.notes.trim(),
      };
      if (editingKpiId) {
        await onUpdateKpi(editingKpiId, payload);
      } else {
        await onCreateKpi(payload);
      }
      setKpiFormOpen(false);
      setEditingKpiId(null);
    } catch (err) {
      setKpiError(err instanceof Error ? err.message : 'Gagal menyimpan point nilai KPI.');
    } finally {
      setSavingKpi(false);
    }
  };

  const handleConfirmDeleteKpi = async () => {
    if (!deleteKpiTarget) return;
    setDeletingKpi(true);
    try {
      await onDeleteKpi(deleteKpiTarget.id);
      setDeleteKpiTarget(null);
    } finally {
      setDeletingKpi(false);
    }
  };

  const handleExportKpi = () => {
    downloadCSV(
      'rekapan-kpi-point-staff.csv',
      [
        'Nama Staff',
        'Jabatan',
        'Outlet',
        'Jumlah Evaluasi',
        'Implementasi SOS',
        'Product Knowledge',
        'Preparation',
        'Closing Section',
        'Rata-rata Nilai KPI',
        'Predikat',
      ],
      recapByStaff.map((r) => [
        r.staffName,
        r.staffRole,
        r.outlet,
        r.count,
        r.avgSos.toFixed(1),
        r.avgPk.toFixed(1),
        r.avgPrep.toFixed(1),
        r.avgClosing.toFixed(1),
        r.avgKpi.toFixed(2),
        getScoreAssessment(r.avgKpi).label,
      ])
    );
  };

  const previewKpi = calculateKpiAverage(
    Number(kpiForm.implementasiSos || 0),
    Number(kpiForm.productKnowledge || 0),
    Number(kpiForm.preparation || 0),
    Number(kpiForm.closingSection || 0)
  );
  const previewGrade = getScoreAssessment(previewKpi);
  const overallGrade = getScoreAssessment(summary.avgKpi);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Man Nama, Jabatan Staff & Point Nilai KPI
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Master daftar staff (Manager s/d Server) beserta hasil point nilai Implementasi SOS, Product Knowledge, Preparation, dan Closing Section yang mempengaruhi KPI.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportKpi}
            className="px-3.5 py-2 inline-flex items-center gap-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV KPI
          </button>
          <button
            type="button"
            onClick={openCreateStaff}
            className="px-3.5 py-2 inline-flex items-center gap-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Tambah Staff
          </button>
          <button
            type="button"
            onClick={() => openCreateKpi()}
            className="px-4 py-2 inline-flex items-center gap-2 text-xs font-medium text-white bg-teal-600 rounded-md hover:bg-teal-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Input Point KPI
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 border-t-2 border-t-teal-600 rounded-lg p-4">
          <div className="text-xs font-medium text-teal-700">Rata-rata KPI Staff</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {formatScore(summary.avgKpi)}
            </span>
          </div>
          <div className={`mt-1 text-xs font-semibold ${overallGrade.toneClass}`}>
            {overallGrade.label}
          </div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-slate-600 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-700">Staff Aktif</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {summary.activeStaffCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">{summary.evalCount} evaluasi KPI</div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-blue-600 rounded-lg p-4">
          <div className="text-xs font-medium text-blue-700">Implementasi SOS</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatScore(summary.avgSos)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Bobot 25% KPI</div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-indigo-600 rounded-lg p-4">
          <div className="text-xs font-medium text-indigo-700">Product Knowledge</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatScore(summary.avgPk)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Bobot 25% KPI</div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-emerald-600 rounded-lg p-4">
          <div className="text-xs font-medium text-emerald-700">Preparation</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatScore(summary.avgPrep)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Bobot 25% KPI</div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-amber-500 rounded-lg p-4">
          <div className="text-xs font-medium text-amber-700">Closing Section</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatScore(summary.avgClosing)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Bobot 25% KPI</div>
        </div>
      </div>

      {/* Mode Switch Tabs & Jabatan Filter */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-slate-100 rounded-md self-start">
          <button
            type="button"
            onClick={() => setActiveTab('kpi')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'kpi'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Point Nilai & KPI Staff ({filteredKpis.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('staff')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'staff'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Man Nama & Jabatan Staff ({filteredStaff.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="role-filter-select" className="text-xs font-medium text-slate-600 whitespace-nowrap">
            Filter Jabatan:
          </label>
          <select
            id="role-filter-select"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'ALL' | StaffRole)}
            className="h-8 px-3 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
          >
            <option value="ALL">Semua Jabatan (7 Posisi)</option>
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* FORM TAMBAH / EDIT STAFF MASTER */}
      {staffFormOpen && (
        <form
          onSubmit={handleSubmitStaff}
          className="bg-white border border-teal-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingStaffId ? 'Edit Data Staff' : 'Tambah Data Nama & Jabatan Staff'}
            </h3>
            <button
              type="button"
              onClick={() => setStaffFormOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-700"
              aria-label="Tutup formulir staff"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {staffError && (
            <div className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
              {staffError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Outlet</label>
              <select
                value={staffForm.outlet}
                onChange={(e) => setStaffForm({ ...staffForm, outlet: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {outlets.length === 0 && !staffForm.outlet && (
                  <option value="">— Belum ada outlet —</option>
                )}
                {staffForm.outlet && !outlets.includes(staffForm.outlet) && (
                  <option value={staffForm.outlet}>{staffForm.outlet}</option>
                )}
                {outlets.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Nama Staff</label>
              <input
                type="text"
                required
                placeholder="Nama lengkap staff"
                value={staffForm.name}
                onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Jabatan</label>
              <select
                value={staffForm.role}
                onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value as StaffRole })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Status</label>
              <select
                value={staffForm.status}
                onChange={(e) =>
                  setStaffForm({ ...staffForm, status: e.target.value as StaffStatus })
                }
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {STAFF_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tanggal Input / Masuk
              </label>
              <input
                type="date"
                value={staffForm.joinDate}
                onChange={(e) => setStaffForm({ ...staffForm, joinDate: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Catatan</label>
            <input
              type="text"
              placeholder="Catatan penempatan section / keterangan..."
              value={staffForm.notes}
              onChange={(e) => setStaffForm({ ...staffForm, notes: e.target.value })}
              className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setStaffFormOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingStaff}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-600 rounded-md hover:bg-teal-700 disabled:opacity-60"
            >
              {savingStaff ? 'Menyimpan...' : editingStaffId ? 'Simpan Perubahan' : 'Simpan Data Staff'}
            </button>
          </div>
        </form>
      )}

      {/* FORM INPUT POINT NILAI & KPI STAFF */}
      {kpiFormOpen && (
        <form
          onSubmit={handleSubmitKpi}
          className="bg-white border border-teal-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingKpiId
                ? 'Edit Point Nilai & KPI Staff'
                : 'Input Hasil Point Nilai Staff (Penentu KPI)'}
            </h3>
            <button
              type="button"
              onClick={() => setKpiFormOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-700"
              aria-label="Tutup formulir KPI"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {kpiError && (
            <div className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
              {kpiError}
            </div>
          )}

          {selectableStaff.length === 0 && (
            <div className="px-3 py-2.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md flex flex-wrap items-center justify-between gap-2">
              <span>
                Belum ada data staff terdaftar pada outlet ini. Anda bisa menambah staff ke master Man Nama & Jabatan Staff atau mengetik manual di bawah.
              </span>
              <button
                type="button"
                onClick={() => {
                  setKpiFormOpen(false);
                  openCreateStaff();
                }}
                className="px-2.5 py-1 text-xs font-medium text-teal-800 bg-white border border-teal-300 rounded hover:bg-teal-50 whitespace-nowrap"
              >
                + Tambah Staff ke Master
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {selectableStaff.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Pilih dari Master Staff
                </label>
                <select
                  value={kpiForm.staffId}
                  onChange={(e) => handleSelectStaffForKpi(e.target.value)}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="">— Input / Pilih Manual —</option>
                  {selectableStaff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.role})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Outlet</label>
              <select
                value={kpiForm.outlet}
                onChange={(e) => setKpiForm({ ...kpiForm, outlet: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {outlets.length === 0 && !kpiForm.outlet && (
                  <option value="">— Belum ada outlet —</option>
                )}
                {kpiForm.outlet && !outlets.includes(kpiForm.outlet) && (
                  <option value={kpiForm.outlet}>{kpiForm.outlet}</option>
                )}
                {outlets.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Nama Staff</label>
              <input
                type="text"
                required
                placeholder="Nama staff yang dinilai"
                value={kpiForm.staffName}
                onChange={(e) => setKpiForm({ ...kpiForm, staffName: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Jabatan</label>
              <select
                value={kpiForm.staffRole}
                onChange={(e) =>
                  setKpiForm({ ...kpiForm, staffRole: e.target.value as StaffRole })
                }
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 4 Aspek Point Penentu KPI */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Implementasi SOS (0–100)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="100"
                required
                placeholder="0 – 100"
                value={kpiForm.implementasiSos}
                onChange={(e) => setKpiForm({ ...kpiForm, implementasiSos: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Product Knowledge (0–100)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="100"
                required
                placeholder="0 – 100"
                value={kpiForm.productKnowledge}
                onChange={(e) => setKpiForm({ ...kpiForm, productKnowledge: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Preparation (0–100)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="100"
                required
                placeholder="0 – 100"
                value={kpiForm.preparation}
                onChange={(e) => setKpiForm({ ...kpiForm, preparation: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Closing Section (0–100)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="100"
                required
                placeholder="0 – 100"
                value={kpiForm.closingSection}
                onChange={(e) => setKpiForm({ ...kpiForm, closingSection: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="bg-teal-50/70 border border-teal-200 rounded-md px-3 py-2 flex flex-col justify-center">
              <div className="text-[11px] font-medium text-teal-800">Kalkulasi Nilai KPI</div>
              <div className="flex items-baseline gap-2">
                <span className="text-lg font-semibold font-mono tabular-nums text-teal-900">
                  {previewKpi.toFixed(2)}
                </span>
                <span className={`text-xs font-semibold ${previewGrade.toneClass}`}>
                  {previewGrade.label}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tanggal Penilaian
              </label>
              <input
                type="date"
                required
                value={kpiForm.date}
                onChange={(e) => setKpiForm({ ...kpiForm, date: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Penilai</label>
              <input
                type="text"
                placeholder="Misal: Restaurant Manager"
                value={kpiForm.evaluator}
                onChange={(e) => setKpiForm({ ...kpiForm, evaluator: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Catatan Evaluasi
              </label>
              <input
                type="text"
                placeholder="Feedback coaching atau catatan KPI..."
                value={kpiForm.notes}
                onChange={(e) => setKpiForm({ ...kpiForm, notes: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setKpiFormOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingKpi}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-600 rounded-md hover:bg-teal-700 disabled:opacity-60"
            >
              {savingKpi ? 'Menyimpan...' : editingKpiId ? 'Simpan Perubahan' : 'Simpan Point KPI'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 1: POINT NILAI & KPI STAFF */}
      {activeTab === 'kpi' && (
        <>
          {/* Tabel Rekapan KPI per Staff */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-teal-50/40">
              <h3 className="text-sm font-semibold text-slate-900">
                Tabel Rekapan Hasil Point Nilai & KPI per Staff
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Rata-rata point Implementasi SOS, Product Knowledge, Preparation, dan Closing Section yang membentuk skor KPI akhir tiap staff.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-2.5 px-4 whitespace-nowrap">Nama Staff</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Jabatan</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Outlet</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Evaluasi</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Impl. SOS</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Prod. Knowledge</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Preparation</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Closing Section</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Nilai KPI</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Predikat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {recapByStaff.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-8 px-4 text-center text-sm text-slate-500">
                        Belum ada data penilaian point KPI staff pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    recapByStaff.map((r) => {
                      const grade = getScoreAssessment(r.avgKpi);
                      return (
                        <tr key={r.key} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                            {r.staffName}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                            {r.staffRole}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                            {r.outlet}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                            {r.count}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                            {formatScore(r.avgSos)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                            {formatScore(r.avgPk)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                            {formatScore(r.avgPrep)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                            {formatScore(r.avgClosing)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-teal-700">
                            {formatScore(r.avgKpi, 2)}
                          </td>
                          <td className={`py-2.5 px-4 text-xs font-semibold whitespace-nowrap ${grade.toneClass}`}>
                            {grade.label}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Tabel Rekapan per Jabatan (7 Posisi) */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70">
              <h3 className="text-sm font-semibold text-slate-900">
                Tabel Rekapan KPI per Jabatan Staff
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Perbandingan performa 7 jabatan: Restaurant Manager, Supervisor, Captain, Cashier, Greeter, Checker, dan Server.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-2.5 px-4 whitespace-nowrap">Jabatan</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Jml Staff</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Evaluasi</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Avg SOS</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Avg Prod. Knowledge</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Avg Preparation</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Avg Closing</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Rata-rata KPI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {recapByRole.map((row) => (
                    <tr key={row.role} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {row.role}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {row.staffCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {row.evalCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatScore(row.avgSos)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatScore(row.avgPk)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatScore(row.avgPrep)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatScore(row.avgClosing)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-teal-700">
                        {formatScore(row.avgKpi, 2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* List Data Input Point Nilai Staff */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70">
              <h3 className="text-sm font-semibold text-slate-900">
                List Data Input Point Nilai Staff
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Riwayat setiap penilaian point staff (SOS, Product Knowledge, Preparation, Closing Section).
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-2.5 px-4 whitespace-nowrap">Tanggal</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Outlet</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Nama Staff</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Jabatan</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">SOS</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Prod. Know</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Prep</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Closing</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">KPI</th>
                    <th className="py-2.5 px-4">Penilai</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredKpis.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-10 px-4 text-center text-sm text-slate-500">
                        Tidak ada data point nilai staff yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    filteredKpis.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                          {formatDateID(item.date)}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                          {item.outlet}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-semibold text-slate-900 whitespace-nowrap">
                          {item.staffName}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                          {item.staffRole}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                          {formatScore(item.implementasiSos)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                          {formatScore(item.productKnowledge)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                          {formatScore(item.preparation)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                          {formatScore(item.closingSection)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs font-semibold text-teal-700">
                          {formatScore(item.kpiScore, 2)}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                          {item.evaluator}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditKpi(item)}
                              className="p-1.5 text-slate-500 hover:text-teal-700 rounded hover:bg-teal-50"
                              title="Edit"
                              aria-label={`Edit KPI ${item.staffName}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteKpiTarget(item)}
                              className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                              title="Hapus"
                              aria-label={`Hapus KPI ${item.staffName}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* TAB 2: MAN NAMA & JABATAN STAFF */}
      {activeTab === 'staff' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-teal-50/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Daftar Man Nama & Jabatan Staff
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Database personil outlet untuk jabatan Restaurant Manager, Restaurant Supervisor, Restaurant Captain, Cashier, Greeter, Checker, dan Server.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateStaff}
              className="px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-teal-600 rounded-md hover:bg-teal-700 whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Tambah Staff Baru
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4 whitespace-nowrap">Nama Staff</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Jabatan</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Outlet</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Tanggal Masuk</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Avg KPI</th>
                  <th className="py-2.5 px-4">Catatan</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredStaff.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 px-4 text-center text-sm text-slate-500">
                      Belum ada data staff terdaftar. Klik tombol "Tambah Staff" untuk mendaftarkan personil outlet.
                    </td>
                  </tr>
                ) : (
                  filteredStaff.map((member) => {
                    const memberEvals = staffKpis.filter(
                      (k) =>
                        k.staffId === member.id ||
                        (k.staffName === member.name && k.outlet === member.outlet)
                    );
                    const avgKpi =
                      memberEvals.length > 0
                        ? memberEvals.reduce((a, e) => a + e.kpiScore, 0) / memberEvals.length
                        : null;
                    return (
                      <tr key={member.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                          {member.name}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-medium text-teal-800 whitespace-nowrap">
                          {member.role}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                          {member.outlet}
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                          {formatDateID(member.joinDate)}
                        </td>
                        <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              member.status === 'Aktif' ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            {member.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-teal-700 whitespace-nowrap">
                          {formatScore(avgKpi, 2)}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600 max-w-xs truncate">
                          {member.notes || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openCreateKpi(member)}
                              className="p-1.5 text-teal-700 hover:bg-teal-50 rounded"
                              title={`Nilai KPI ${member.name}`}
                              aria-label={`Nilai KPI ${member.name}`}
                            >
                              <Award className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditStaff(member)}
                              className="p-1.5 text-slate-500 hover:text-teal-700 rounded hover:bg-teal-50"
                              title="Edit Staff"
                              aria-label={`Edit staff ${member.name}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteStaffTarget(member)}
                              className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                              title="Hapus Staff"
                              aria-label={`Hapus staff ${member.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <ConfirmDialog
        open={Boolean(deleteStaffTarget)}
        title="Hapus Data Staff"
        description={
          deleteStaffTarget
            ? `Hapus "${deleteStaffTarget.name}" (${deleteStaffTarget.role}) dari daftar master staff?`
            : ''
        }
        busy={deletingStaff}
        onCancel={() => setDeleteStaffTarget(null)}
        onConfirm={handleConfirmDeleteStaff}
      />

      <ConfirmDialog
        open={Boolean(deleteKpiTarget)}
        title="Hapus Point Nilai KPI"
        description={
          deleteKpiTarget
            ? `Hapus catatan evaluasi KPI untuk "${deleteKpiTarget.staffName}" tanggal ${formatDateID(deleteKpiTarget.date)}?`
            : ''
        }
        busy={deletingKpi}
        onCancel={() => setDeleteKpiTarget(null)}
        onConfirm={handleConfirmDeleteKpi}
      />
    </div>
  );
}

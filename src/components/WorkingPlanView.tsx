import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  PeriodFilter,
  WorkingPlanArea,
  WorkingPlanItem,
  WorkingPlanStatus,
} from '../types/erp';
import {
  DAY_NAMES_MON_SUN,
  WORKING_PLAN_AREAS,
  WORKING_PLAN_STATUSES,
} from '../types/erp';
import {
  downloadCSV,
  formatDateID,
  formatPercent,
  getDayNameMonSun,
  getTodayIsoDate,
  getWeekMonToSun,
  matchesOutletFilter,
  matchesPeriodFilter,
  shiftIsoDays,
} from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

interface WorkingPlanViewProps {
  workingPlans: WorkingPlanItem[];
  outlets: string[];
  filter: PeriodFilter;
  onCreate: (payload: Omit<WorkingPlanItem, 'id' | 'createdAt'>) => Promise<void>;
  onUpdate: (
    id: string,
    payload: Partial<Omit<WorkingPlanItem, 'id' | 'createdAt'>>
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

function getStatusColorClass(status: WorkingPlanStatus): string {
  if (status === 'Done') return 'text-emerald-700';
  if (status === 'In Progress') return 'text-blue-700';
  if (status === 'Tertunda') return 'text-red-700';
  return 'text-slate-700';
}

export function WorkingPlanView({
  workingPlans,
  outlets,
  filter,
  onCreate,
  onUpdate,
  onDelete,
}: WorkingPlanViewProps) {
  const defaultOutlet =
    filter.outlet !== 'ALL' ? filter.outlet : outlets[0] ?? '';

  const [weekAnchorDate, setWeekAnchorDate] = useState<string>(getTodayIsoDate());
  const [scopeMode, setScopeMode] = useState<'week' | 'filter'>('week');
  const [recapMode, setRecapMode] = useState<'day' | 'outlet'>('day');
  const [statusFilter, setStatusFilter] = useState<'ALL' | WorkingPlanStatus>('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<{
    outlet: string;
    date: string;
    title: string;
    description: string;
    area: WorkingPlanArea;
    pic: string;
    status: WorkingPlanStatus;
  }>({
    outlet: defaultOutlet,
    date: getTodayIsoDate(),
    title: '',
    description: '',
    area: 'Operasional',
    pic: '',
    status: 'Planned',
  });
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<WorkingPlanItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const weekInfo = useMemo(() => getWeekMonToSun(weekAnchorDate), [weekAnchorDate]);

  const scopedPlans = useMemo(() => {
    const q = filter.search.trim().toLowerCase();
    return workingPlans
      .filter((item) => matchesOutletFilter(item.outlet, filter.outlet))
      .filter((item) => {
        if (scopeMode === 'week') {
          return item.date >= weekInfo.mondayIso && item.date <= weekInfo.sundayIso;
        }
        return matchesPeriodFilter(item.date, filter);
      })
      .filter((item) => {
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.pic.toLowerCase().includes(q) ||
          item.outlet.toLowerCase().includes(q) ||
          item.area.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [workingPlans, filter, scopeMode, weekInfo]);

  const filteredList = useMemo(() => {
    return scopedPlans.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      return true;
    });
  }, [scopedPlans, statusFilter]);

  const summary = useMemo(() => {
    const total = scopedPlans.length;
    const planned = scopedPlans.filter((i) => i.status === 'Planned').length;
    const inProgress = scopedPlans.filter((i) => i.status === 'In Progress').length;
    const done = scopedPlans.filter((i) => i.status === 'Done').length;
    const delayed = scopedPlans.filter((i) => i.status === 'Tertunda').length;
    const completionRate = total > 0 ? (done / total) * 100 : null;
    return { total, planned, inProgress, done, delayed, completionRate };
  }, [scopedPlans]);

  const recapByDay = useMemo(() => {
    return DAY_NAMES_MON_SUN.map((dayName) => {
      const items = scopedPlans.filter((i) => getDayNameMonSun(i.date) === dayName);
      const planned = items.filter((i) => i.status === 'Planned').length;
      const inProgress = items.filter((i) => i.status === 'In Progress').length;
      const done = items.filter((i) => i.status === 'Done').length;
      const delayed = items.filter((i) => i.status === 'Tertunda').length;
      const total = items.length;
      return {
        label: dayName,
        planned,
        inProgress,
        done,
        delayed,
        total,
        rate: total > 0 ? (done / total) * 100 : null,
      };
    });
  }, [scopedPlans]);

  const recapByOutlet = useMemo(() => {
    const names = Array.from(
      new Set([...outlets, ...scopedPlans.map((p) => p.outlet)])
    );
    return names.map((outletName) => {
      const items = scopedPlans.filter((i) => i.outlet === outletName);
      const planned = items.filter((i) => i.status === 'Planned').length;
      const inProgress = items.filter((i) => i.status === 'In Progress').length;
      const done = items.filter((i) => i.status === 'Done').length;
      const delayed = items.filter((i) => i.status === 'Tertunda').length;
      const total = items.length;
      return {
        label: outletName,
        planned,
        inProgress,
        done,
        delayed,
        total,
        rate: total > 0 ? (done / total) * 100 : null,
      };
    });
  }, [outlets, scopedPlans]);

  const openCreateForm = (presetDate?: string) => {
    setEditingId(null);
    setForm({
      outlet: filter.outlet !== 'ALL' ? filter.outlet : outlets[0] ?? '',
      date: presetDate ?? (filter.mode === 'date' ? filter.date : getTodayIsoDate()),
      title: '',
      description: '',
      area: 'Operasional',
      pic: '',
      status: 'Planned',
    });
    setErrorMsg('');
    setFormOpen(true);
  };

  const openEditForm = (item: WorkingPlanItem) => {
    setEditingId(item.id);
    setForm({
      outlet: item.outlet,
      date: item.date,
      title: item.title,
      description: item.description,
      area: item.area,
      pic: item.pic,
      status: item.status,
    });
    setErrorMsg('');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.outlet.trim()) {
      setErrorMsg('Outlet wajib dipilih. Tambahkan outlet terlebih dahulu di Filter Bar atas.');
      return;
    }
    if (!form.date || !form.title.trim()) {
      setErrorMsg('Tanggal dan Judul Agenda Kerja wajib diisi.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const payload = {
        outlet: form.outlet,
        date: form.date,
        title: form.title.trim(),
        description: form.description.trim(),
        area: form.area,
        pic: form.pic.trim() || 'MOD Outlet',
        status: form.status,
      };
      if (editingId) {
        await onUpdate(editingId, payload);
      } else {
        await onCreate(payload);
      }
      setFormOpen(false);
      setEditingId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan agenda.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDelete(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCSV = () => {
    const headers = [
      'Outlet',
      'Tanggal',
      'Hari',
      'Area Kerja',
      'Agenda Kerja',
      'Keterangan',
      'PIC',
      'Status',
    ];
    const rows = filteredList.map((item) => [
      item.outlet,
      item.date,
      getDayNameMonSun(item.date),
      item.area,
      item.title,
      item.description,
      item.pic,
      item.status,
    ]);
    downloadCSV('working-plan-senin-minggu.csv', headers, rows);
  };

  const activeRecapRows = recapMode === 'day' ? recapByDay : recapByOutlet;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Working Plan — Agenda Kerja Mingguan (Senin – Minggu)
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Perencanaan dan pemantauan status agenda kerja outlet setiap minggu dari hari Senin sampai Minggu.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCSV}
            className="px-3.5 py-2 inline-flex items-center gap-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => openCreateForm()}
            className="px-4 py-2 inline-flex items-center gap-2 text-xs font-medium text-white bg-cyan-700 rounded-md hover:bg-cyan-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Input Agenda Kerja
          </button>
        </div>
      </div>

      {/* Week Navigator Bar (Senin - Minggu) */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setScopeMode('week')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                scopeMode === 'week'
                  ? 'bg-cyan-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Per Minggu (Senin–Minggu)
            </button>
            <button
              type="button"
              onClick={() => setScopeMode('filter')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                scopeMode === 'filter'
                  ? 'bg-cyan-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sesuai Filter Periode Atas
            </button>
          </div>

          {scopeMode === 'week' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setWeekAnchorDate(shiftIsoDays(weekInfo.mondayIso, -7))}
                className="h-9 px-2.5 inline-flex items-center gap-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                title="Minggu sebelumnya"
              >
                <ChevronLeft className="h-4 w-4" />
                Minggu Lalu
              </button>
              <button
                type="button"
                onClick={() => setWeekAnchorDate(getTodayIsoDate())}
                className="h-9 px-3 text-xs font-medium text-cyan-800 bg-cyan-50 border border-cyan-200 rounded-md hover:bg-cyan-100 whitespace-nowrap"
              >
                Minggu Ini
              </button>
              <button
                type="button"
                onClick={() => setWeekAnchorDate(shiftIsoDays(weekInfo.mondayIso, 7))}
                className="h-9 px-2.5 inline-flex items-center gap-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                title="Minggu berikutnya"
              >
                Minggu Depan
                <ChevronRight className="h-4 w-4" />
              </button>
              <input
                type="date"
                value={weekAnchorDate}
                onChange={(e) => e.target.value && setWeekAnchorDate(e.target.value)}
                aria-label="Lompat ke minggu dari tanggal"
                className="h-9 px-3 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-cyan-600"
              />
            </div>
          )}
        </div>

        <div className="text-xs text-slate-600">
          {scopeMode === 'week' ? (
            <span>
              Rentang Minggu:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                Senin, {formatDateID(weekInfo.mondayIso)} – Minggu, {formatDateID(weekInfo.sundayIso)}
              </strong>
            </span>
          ) : (
            <span>Menampilkan agenda sesuai filter Tanggal / Bulan / Tahun di atas.</span>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 border-t-2 border-t-cyan-600 rounded-lg p-4">
          <div className="text-xs font-medium text-cyan-700">Total Agenda Kerja</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {summary.total}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Planned: {summary.planned} · In Progress: {summary.inProgress}
          </div>
        </div>

        <div className="bg-white border border-slate-200 border-t-2 border-t-emerald-600 rounded-lg p-4">
          <div className="text-xs font-medium text-emerald-700">Agenda Selesai (Done)</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {summary.done}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Tingkat penyelesaian: {formatPercent(summary.completionRate, 1)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 border-t-2 border-t-blue-600 rounded-lg p-4">
          <div className="text-xs font-medium text-blue-700">Sedang Dikerjakan</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {summary.inProgress}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Status In Progress
          </div>
        </div>

        <div className="bg-white border border-slate-200 border-t-2 border-t-red-600 rounded-lg p-4">
          <div className="text-xs font-medium text-red-700">Agenda Tertunda</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {summary.delayed}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Perlu penjadwalan ulang / eskalasi
          </div>
        </div>
      </div>

      {/* Inline Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-cyan-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingId ? 'Edit Agenda Kerja' : 'Input Agenda Working Plan Baru'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-700 rounded"
              aria-label="Tutup form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {errorMsg && (
            <div className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Outlet
              </label>
              <select
                value={form.outlet}
                onChange={(e) => setForm({ ...form, outlet: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-cyan-600"
              >
                {outlets.length === 0 && !form.outlet && (
                  <option value="">— Belum ada outlet —</option>
                )}
                {form.outlet && !outlets.includes(form.outlet) && (
                  <option value={form.outlet}>{form.outlet}</option>
                )}
                {outlets.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tanggal (Senin–Minggu)
              </label>
              <input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-cyan-600"
              />
              <div className="mt-1 text-[11px] font-medium text-cyan-700">
                Hari: {getDayNameMonSun(form.date)}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Area Kerja
              </label>
              <select
                value={form.area}
                onChange={(e) =>
                  setForm({ ...form, area: e.target.value as WorkingPlanArea })
                }
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-cyan-600"
              >
                {WORKING_PLAN_AREAS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Status Agenda
              </label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as WorkingPlanStatus })
                }
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-cyan-600"
              >
                {WORKING_PLAN_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Agenda Kerja / Judul Aktivitas
              </label>
              <input
                type="text"
                required
                placeholder="Contoh: Deep Cleaning Exhaust Hood & Kalibrasi Chiller"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-cyan-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                PIC Penanggung Jawab
              </label>
              <input
                type="text"
                placeholder="Nama & Jabatan PIC"
                value={form.pic}
                onChange={(e) => setForm({ ...form, pic: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-cyan-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Keterangan / Target Pencapaian
            </label>
            <textarea
              rows={2}
              placeholder="Detail langkah kerja atau target hasil yang diharapkan..."
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full p-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-cyan-600"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-cyan-700 rounded-md hover:bg-cyan-800 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Agenda'}
            </button>
          </div>
        </form>
      )}

      {/* Papan Jadwal Mingguan (Senin - Minggu) */}
      {scopeMode === 'week' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-cyan-50/50 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Agenda Kerja Harian (Senin – Minggu)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Klik tombol + pada hari tertentu untuk langsung menjadwalkan agenda di hari tersebut.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-7 divide-y md:divide-y-0 md:divide-x divide-slate-200">
            {weekInfo.days.map((dayObj) => {
              const dayTasks = filteredList.filter((i) => i.date === dayObj.date);
              const isToday = dayObj.date === getTodayIsoDate();
              return (
                <div
                  key={dayObj.date}
                  className={`flex flex-col min-h-[220px] ${
                    isToday ? 'bg-cyan-50/30' : 'bg-white'
                  }`}
                >
                  <div className="px-3 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/80">
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        {dayObj.dayName}
                        {isToday && (
                          <span className="ml-1.5 text-[11px] font-medium text-cyan-700">
                            · Hari ini
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        {formatDateID(dayObj.date)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCreateForm(dayObj.date)}
                      className="p-1 text-cyan-700 hover:bg-cyan-100 rounded transition-colors"
                      title={`Tambah agenda hari ${dayObj.dayName}`}
                      aria-label={`Tambah agenda hari ${dayObj.dayName}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="p-2.5 space-y-2.5 flex-1">
                    {dayTasks.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-400">
                        Belum ada agenda
                      </div>
                    ) : (
                      dayTasks.map((task) => (
                        <div
                          key={task.id}
                          className="p-2.5 bg-slate-50 border border-slate-200 rounded-md space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500">
                            <span className="font-medium text-slate-700 truncate">
                              {task.outlet}
                            </span>
                            <button
                              type="button"
                              onClick={() => openEditForm(task)}
                              className="p-0.5 text-slate-400 hover:text-slate-800 shrink-0"
                              title="Edit agenda"
                              aria-label="Edit agenda"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          </div>
                          <div className="text-xs font-semibold text-slate-900 leading-snug">
                            {task.title}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {task.area} · {task.pic}
                          </div>
                          <select
                            value={task.status}
                            onChange={(e) =>
                              onUpdate(task.id, {
                                status: e.target.value as WorkingPlanStatus,
                              })
                            }
                            aria-label={`Status ${task.title}`}
                            className={`w-full h-7 px-2 text-[11px] font-medium bg-white border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-cyan-600 ${getStatusColorClass(
                              task.status
                            )}`}
                          >
                            {WORKING_PLAN_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Tabel Rekapan Working Plan */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-cyan-50/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Tabel Rekapan Working Plan & Status Penyelesaian
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ringkasan progres agenda kerja berdasarkan hari (Senin–Minggu) atau per Outlet.
            </p>
          </div>
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-md self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setRecapMode('day')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                recapMode === 'day'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Per Hari (Senin–Minggu)
            </button>
            <button
              type="button"
              onClick={() => setRecapMode('outlet')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                recapMode === 'outlet'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Per Outlet
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4">
                  {recapMode === 'day' ? 'Hari (Senin–Minggu)' : 'Outlet'}
                </th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Planned</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">In Progress</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Done</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Tertunda</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Total Agenda</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">% Selesai</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {activeRecapRows.map((r) => (
                <tr key={r.label} className="hover:bg-slate-50 transition-colors">
                  <td className="py-2.5 px-4 font-medium text-slate-900">{r.label}</td>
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
                <td className="py-3 px-4">Grand Total</td>
                <td className="py-3 px-4 text-right font-mono tabular-nums">
                  {summary.planned}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-blue-700">
                  {summary.inProgress}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                  {summary.done}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">
                  {summary.delayed}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums">
                  {summary.total}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums">
                  {formatPercent(summary.completionRate, 1)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* List Data Agenda Kerja */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              List Data Agenda Working Plan
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Daftar terperinci agenda kerja beserta outlet, hari, PIC, dan status terkini.
            </p>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | WorkingPlanStatus)}
            aria-label="Filter Status Working Plan"
            className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-cyan-600 self-start sm:self-auto"
          >
            <option value="ALL">Semua Status</option>
            {WORKING_PLAN_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Hari & Tanggal</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Outlet</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Area</th>
                <th className="py-2.5 px-4">Agenda Kerja & Keterangan</th>
                <th className="py-2.5 px-4 whitespace-nowrap">PIC</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-sm text-slate-500">
                    Belum ada agenda kerja pada rentang waktu ini.{' '}
                    <button
                      type="button"
                      onClick={() => openCreateForm()}
                      className="text-cyan-700 font-medium hover:underline"
                    >
                      Tambah agenda pertama
                    </button>
                  </td>
                </tr>
              ) : (
                filteredList.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="text-xs font-semibold text-slate-900">
                        {getDayNameMonSun(item.date)}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-slate-500">
                        {formatDateID(item.date)}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {item.outlet}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {item.area}
                    </td>
                    <td className="py-2.5 px-4 max-w-md">
                      <div className="font-medium text-slate-900">{item.title}</div>
                      {item.description && (
                        <div className="text-xs text-slate-500 line-clamp-2 mt-0.5">
                          {item.description}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {item.pic}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <select
                        value={item.status}
                        onChange={(e) =>
                          onUpdate(item.id, {
                            status: e.target.value as WorkingPlanStatus,
                          })
                        }
                        aria-label={`Ubah status ${item.title}`}
                        className={`h-8 px-2 text-xs font-medium bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-cyan-600 ${getStatusColorClass(
                          item.status
                        )}`}
                      >
                        {WORKING_PLAN_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditForm(item)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
                          title="Edit agenda"
                          aria-label="Edit agenda"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                          title="Hapus agenda"
                          aria-label="Hapus agenda"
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Agenda Working Plan?"
        description={
          deleteTarget
            ? `Agenda "${deleteTarget.title}" (${deleteTarget.outlet}, ${getDayNameMonSun(deleteTarget.date)} ${formatDateID(deleteTarget.date)}) akan dihapus permanen.`
            : ''
        }
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
        busy={deleting}
      />
    </div>
  );
}

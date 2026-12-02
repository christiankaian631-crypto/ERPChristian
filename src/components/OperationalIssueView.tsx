import { Fragment, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  IssueCategory,
  IssueStatus,
  OperationalIssue,
  PeriodFilter,
} from '../types/erp';
import { ISSUE_CATEGORIES, ISSUE_STATUSES } from '../types/erp';
import { downloadCSV, formatDateID, matchesRecordFilter } from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

interface OperationalIssueViewProps {
  issues: OperationalIssue[];
  outlets: string[];
  filter: PeriodFilter;
  onCreate: (payload: Omit<OperationalIssue, 'id' | 'createdAt'>) => Promise<void>;
  onUpdate: (id: string, payload: Partial<Omit<OperationalIssue, 'id' | 'createdAt'>>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const EMPTY_FORM: {
  outlet: string;
  date: string;
  category: IssueCategory;
  title: string;
  detailIssue: string;
  chronology: string;
  analysis: string;
  actionPlan: string;
  preventive: string;
  pic: string;
  status: IssueStatus;
} = {
  outlet: '',
  date: '2026-12-01',
  category: 'External Issue',
  title: '',
  detailIssue: '',
  chronology: '',
  analysis: '',
  actionPlan: '',
  preventive: '',
  pic: '',
  status: 'Open',
};

function getStatusColorClass(status: IssueStatus): string {
  if (status === 'Resolved') return 'text-emerald-700';
  if (status === 'In Progress') return 'text-amber-700';
  return 'text-red-700';
}

export function OperationalIssueView({
  issues,
  outlets,
  filter,
  onCreate,
  onUpdate,
  onDelete,
}: OperationalIssueViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | IssueCategory>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | IssueStatus>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OperationalIssue | null>(null);
  const [deleting, setDeleting] = useState(false);

  const periodIssues = useMemo(() => {
    const q = filter.search.trim().toLowerCase();
    return issues
      .filter((iss) => matchesRecordFilter(iss.date, iss.outlet, filter))
      .filter((iss) => {
        if (!q) return true;
        return (
          iss.outlet.toLowerCase().includes(q) ||
          iss.title.toLowerCase().includes(q) ||
          iss.detailIssue.toLowerCase().includes(q) ||
          iss.chronology.toLowerCase().includes(q) ||
          iss.analysis.toLowerCase().includes(q) ||
          iss.actionPlan.toLowerCase().includes(q) ||
          iss.preventive.toLowerCase().includes(q) ||
          iss.pic.toLowerCase().includes(q) ||
          iss.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [issues, filter]);

  const filteredIssues = useMemo(() => {
    return periodIssues.filter((iss) => {
      if (categoryFilter !== 'ALL' && iss.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && iss.status !== statusFilter) return false;
      return true;
    });
  }, [periodIssues, categoryFilter, statusFilter]);

  const recapByCategory = useMemo(() => {
    return ISSUE_CATEGORIES.map((cat) => {
      const items = periodIssues.filter((i) => i.category === cat);
      return {
        category: cat,
        total: items.length,
        open: items.filter((i) => i.status === 'Open').length,
        inProgress: items.filter((i) => i.status === 'In Progress').length,
        resolved: items.filter((i) => i.status === 'Resolved').length,
      };
    });
  }, [periodIssues]);

  const openCreateForm = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      outlet: filter.outlet !== 'ALL' ? filter.outlet : outlets[0] ?? '',
      date: filter.mode === 'date' ? filter.date : '2026-12-01',
    });
    setErrorMsg('');
    setFormOpen(true);
  };

  const openEditForm = (item: OperationalIssue) => {
    setEditingId(item.id);
    setForm({
      outlet: item.outlet,
      date: item.date,
      category: item.category,
      title: item.title,
      detailIssue: item.detailIssue,
      chronology: item.chronology,
      analysis: item.analysis,
      actionPlan: item.actionPlan,
      preventive: item.preventive,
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
    if (
      !form.date ||
      !form.detailIssue.trim() ||
      !form.chronology.trim() ||
      !form.analysis.trim() ||
      !form.actionPlan.trim() ||
      !form.preventive.trim()
    ) {
      setErrorMsg(
        'Tanggal, Detail Issue, Kronologi, Analisa, Action Plan, dan Preventif wajib diisi.'
      );
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const payload = {
        outlet: form.outlet,
        date: form.date,
        category: form.category,
        title: form.title.trim() || form.detailIssue.trim().slice(0, 64),
        detailIssue: form.detailIssue.trim(),
        chronology: form.chronology.trim(),
        analysis: form.analysis.trim(),
        actionPlan: form.actionPlan.trim(),
        preventive: form.preventive.trim(),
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
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan issue.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatusChange = async (id: string, status: IssueStatus) => {
    await onUpdate(id, { status });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDelete(deleteTarget.id);
      if (expandedId === deleteTarget.id) setExpandedId(null);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCSV = () => {
    const headers = [
      'Tanggal',
      'Kategori Issue',
      'Judul Singkat',
      'Status',
      'PIC',
      'Detail Issue',
      'Kronologi',
      'Analisa',
      'Action Plan',
      'Preventif',
    ];
    const rows = filteredIssues.map((iss) => [
      iss.date,
      iss.category,
      iss.title,
      iss.status,
      iss.pic,
      iss.detailIssue,
      iss.chronology,
      iss.analysis,
      iss.actionPlan,
      iss.preventive,
    ]);
    downloadCSV('rekapan-operational-issue.csv', headers, rows);
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Operational Issue
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Pencatatan dan analisa akar masalah untuk External Issue, Guest Comment Issue, dan Google Review Issue.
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
            onClick={openCreateForm}
            className="px-4 py-2 inline-flex items-center gap-2 text-xs font-medium text-white bg-amber-600 rounded-md hover:bg-amber-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Input Operational Issue
          </button>
        </div>
      </div>

      {/* Category Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 border-t-2 border-t-amber-500 rounded-lg p-4">
          <div className="text-xs font-medium text-amber-700">Total Issue Periode Ini</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {periodIssues.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {periodIssues.filter((i) => i.status !== 'Resolved').length} aktif ·{' '}
            {periodIssues.filter((i) => i.status === 'Resolved').length} selesai
          </div>
        </div>
        {recapByCategory.map((cat) => (
          <div key={cat.category} className="bg-white border border-slate-200 border-t-2 border-t-slate-400 rounded-lg p-4">
            <div className="text-xs font-medium text-slate-600">{cat.category}</div>
            <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {cat.total}
            </div>
            <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
              Open: {cat.open} · Proses: {cat.inProgress} · Selesai: {cat.resolved}
            </div>
          </div>
        ))}
      </div>

      {/* Input / Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingId ? 'Edit Laporan Operational Issue' : 'Input Laporan Operational Issue Baru'}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Outlet
              </label>
              <select
                value={form.outlet}
                onChange={(e) => setForm({ ...form, outlet: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                Tanggal Kejadian
              </label>
              <input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Kategori Issue
              </label>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm({ ...form, category: e.target.value as IssueCategory })
                }
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {ISSUE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                PIC Penanggung Jawab
              </label>
              <input
                type="text"
                placeholder="Nama & Jabatan (misal: MOD)"
                value={form.pic}
                onChange={(e) => setForm({ ...form, pic: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Status Tindak Lanjut
              </label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as IssueStatus })
                }
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {ISSUE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Judul / Topik Singkat Issue
            </label>
            <input
              type="text"
              placeholder="Ringkasan satu baris untuk identifikasi cepat di tabel"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                1. Detail Issue
              </label>
              <textarea
                required
                rows={3}
                placeholder="Jelaskan permasalahan yang terjadi secara spesifik..."
                value={form.detailIssue}
                onChange={(e) => setForm({ ...form, detailIssue: e.target.value })}
                className="w-full p-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                2. Kronologi
              </label>
              <textarea
                required
                rows={3}
                placeholder="Urutan waktu kejadian dari awal hingga penanganan awal..."
                value={form.chronology}
                onChange={(e) => setForm({ ...form, chronology: e.target.value })}
                className="w-full p-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                3. Analisa
              </label>
              <textarea
                required
                rows={3}
                placeholder="Analisa akar masalah (Root Cause) mengapa isu ini terjadi..."
                value={form.analysis}
                onChange={(e) => setForm({ ...form, analysis: e.target.value })}
                className="w-full p-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                4. Action Plan
              </label>
              <textarea
                required
                rows={3}
                placeholder="Langkah perbaikan langsung yang dilakukan saat ini..."
                value={form.actionPlan}
                onChange={(e) => setForm({ ...form, actionPlan: e.target.value })}
                className="w-full p-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              5. Preventif (Langkah Pencegahan)
            </label>
            <textarea
              required
              rows={2}
              placeholder="Perubahan SOP, checklist, atau kontrol agar isu tidak terulang di masa depan..."
              value={form.preventive}
              onChange={(e) => setForm({ ...form, preventive: e.target.value })}
              className="w-full p-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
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
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Issue'}
            </button>
          </div>
        </form>
      )}

      {/* Tabel Rekapan Operational Issue per Kategori */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-amber-50/40">
          <h3 className="text-sm font-semibold text-slate-900">
            Tabel Rekapan Operational Issue per Kategori
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Distribusi status penyelesaian untuk setiap kategori isu operasional.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4">Kategori Issue</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Open</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">In Progress</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Resolved</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Total Issue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {recapByCategory.map((row) => (
                <tr key={row.category} className="hover:bg-slate-50 transition-colors">
                  <td className="py-2.5 px-4 font-medium text-slate-900">{row.category}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-700">
                    {row.open}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700">
                    {row.inProgress}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                    {row.resolved}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {row.total}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                <td className="py-3 px-4">Grand Total</td>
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
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* List Data Input & Analisa Operational Issue */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              List Data Operational Issue & Analisa RCA
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Klik baris untuk membaca lengkap Detail Issue, Kronologi, Analisa, Action Plan, dan Preventif.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setCategoryFilter('ALL')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  categoryFilter === 'ALL'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua
              </button>
              {ISSUE_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    categoryFilter === cat
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | IssueStatus)}
              aria-label="Filter Status Issue"
              className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="ALL">Semua Status</option>
              {ISSUE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4 w-8"></th>
                <th className="py-2.5 px-4 whitespace-nowrap">Tanggal</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Outlet</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Kategori</th>
                <th className="py-2.5 px-4">Topik & Ringkasan Detail</th>
                <th className="py-2.5 px-4 whitespace-nowrap">PIC</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredIssues.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-sm text-slate-500">
                    Tidak ada laporan Operational Issue pada filter yang dipilih.{' '}
                    <button
                      type="button"
                      onClick={openCreateForm}
                      className="text-blue-700 font-medium hover:underline"
                    >
                      Tambah laporan issue
                    </button>
                  </td>
                </tr>
              ) : (
                filteredIssues.map((item) => {
                  const isExpanded = expandedId === item.id;
                  return (
                    <Fragment key={item.id}>
                      <tr
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        className="hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4 text-slate-400">
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                          {formatDateID(item.date)}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                          {item.outlet}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                          {item.category}
                        </td>
                        <td className="py-3 px-4 max-w-md">
                          <div className="font-medium text-slate-900 truncate">
                            {item.title}
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {item.detailIssue}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {item.pic}
                        </td>
                        <td
                          className="py-3 px-4 whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <select
                            value={item.status}
                            onChange={(e) =>
                              handleQuickStatusChange(
                                item.id,
                                e.target.value as IssueStatus
                              )
                            }
                            aria-label={`Ubah status ${item.title}`}
                            className={`h-7 px-2 text-xs font-medium bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-blue-600 ${getStatusColorClass(
                              item.status
                            )}`}
                          >
                            {ISSUE_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td
                          className="py-3 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditForm(item)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
                              title="Edit issue"
                              aria-label="Edit issue"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                              title="Hapus issue"
                              aria-label="Hapus issue"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr key={`${item.id}-detail`} className="bg-slate-50/70">
                          <td colSpan={8} className="px-6 py-5 border-t border-slate-200">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                              <div>
                                <h4 className="text-xs font-semibold text-slate-900 mb-1">
                                  Detail Issue
                                </h4>
                                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                                  {item.detailIssue}
                                </p>
                              </div>

                              <div>
                                <h4 className="text-xs font-semibold text-slate-900 mb-1">
                                  Kronologi
                                </h4>
                                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                                  {item.chronology}
                                </p>
                              </div>

                              <div>
                                <h4 className="text-xs font-semibold text-slate-900 mb-1">
                                  Analisa
                                </h4>
                                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                                  {item.analysis}
                                </p>
                              </div>

                              <div>
                                <h4 className="text-xs font-semibold text-slate-900 mb-1">
                                  Action Plan
                                </h4>
                                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                                  {item.actionPlan}
                                </p>
                              </div>

                              <div className="lg:col-span-2 pt-3 border-t border-slate-200">
                                <h4 className="text-xs font-semibold text-slate-900 mb-1">
                                  Preventif (Tindakan Pencegahan Berkelanjutan)
                                </h4>
                                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                                  {item.preventive}
                                </p>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Laporan Operational Issue?"
        description={
          deleteTarget
            ? `Laporan "${deleteTarget.title}" (${deleteTarget.category}) tanggal ${formatDateID(deleteTarget.date)} akan dihapus permanen.`
            : ''
        }
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
        busy={deleting}
      />
    </div>
  );
}

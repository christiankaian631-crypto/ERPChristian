import { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { PeriodFilter, QualityAssuranceEntry } from '../types/erp';
import { QA_AUDIT_AREAS } from '../types/erp';
import {
  downloadCSV,
  formatDateID,
  formatMonthYearID,
  formatScore,
  getScoreAssessment,
  getTodayIsoDate,
  matchesRecordFilter,
} from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

interface QualityAssuranceViewProps {
  entries: QualityAssuranceEntry[];
  outlets: string[];
  filter: PeriodFilter;
  onCreate: (payload: Omit<QualityAssuranceEntry, 'id' | 'createdAt'>) => Promise<void>;
  onUpdate: (
    id: string,
    payload: Partial<Omit<QualityAssuranceEntry, 'id' | 'createdAt'>>
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const EMPTY_FORM = {
  outlet: '',
  date: getTodayIsoDate(),
  score: '',
  auditArea: QA_AUDIT_AREAS[0],
  auditor: '',
  notes: '',
};

export function QualityAssuranceView({
  entries,
  outlets,
  filter,
  onCreate,
  onUpdate,
  onDelete,
}: QualityAssuranceViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [recapGrouping, setRecapGrouping] = useState<'daily' | 'monthly'>('daily');
  const [deleteTarget, setDeleteTarget] = useState<QualityAssuranceEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredEntries = useMemo(() => {
    const q = filter.search.trim().toLowerCase();
    return entries
      .filter((e) => matchesRecordFilter(e.date, e.outlet, filter))
      .filter((e) => {
        if (!q) return true;
        return (
          e.outlet.toLowerCase().includes(q) ||
          e.auditArea.toLowerCase().includes(q) ||
          e.auditor.toLowerCase().includes(q) ||
          e.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [entries, filter]);

  const summary = useMemo(() => {
    if (filteredEntries.length === 0) {
      return { avg: null as number | null, min: null as number | null, max: null as number | null, count: 0 };
    }
    const scores = filteredEntries.map((e) => e.score);
    const total = scores.reduce((a, b) => a + b, 0);
    return {
      avg: total / scores.length,
      min: Math.min(...scores),
      max: Math.max(...scores),
      count: scores.length,
    };
  }, [filteredEntries]);

  const recapRows = useMemo(() => {
    const map = new Map<string, { key: string; scores: number[] }>();
    for (const item of filteredEntries) {
      const key = recapGrouping === 'daily' ? item.date : item.date.slice(0, 7);
      const curr = map.get(key) ?? { key, scores: [] };
      curr.scores.push(item.score);
      map.set(key, curr);
    }
    return Array.from(map.values())
      .map((row) => ({
        key: row.key,
        count: row.scores.length,
        avg: row.scores.reduce((a, b) => a + b, 0) / row.scores.length,
        min: Math.min(...row.scores),
        max: Math.max(...row.scores),
      }))
      .sort((a, b) => b.key.localeCompare(a.key));
  }, [filteredEntries, recapGrouping]);

  const openCreateForm = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      outlet: filter.outlet !== 'ALL' ? filter.outlet : outlets[0] ?? '',
      date: filter.mode === 'date' ? filter.date : getTodayIsoDate(),
    });
    setErrorMsg('');
    setFormOpen(true);
  };

  const openEditForm = (item: QualityAssuranceEntry) => {
    setEditingId(item.id);
    setForm({
      outlet: item.outlet,
      date: item.date,
      score: String(item.score),
      auditArea: item.auditArea,
      auditor: item.auditor,
      notes: item.notes,
    });
    setErrorMsg('');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const scoreNum = Number(form.score);
    if (!form.outlet.trim()) {
      setErrorMsg('Outlet wajib dipilih. Tambahkan outlet terlebih dahulu di Filter Bar atas.');
      return;
    }
    if (!form.date) {
      setErrorMsg('Tanggal wajib diisi.');
      return;
    }
    if (!Number.isFinite(scoreNum) || scoreNum < 0 || scoreNum > 100) {
      setErrorMsg('Nilai Quality Assurance harus antara 0 hingga 100.');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const payload = {
        outlet: form.outlet,
        date: form.date,
        score: scoreNum,
        auditArea: form.auditArea.trim() || 'Audit Lengkap Outlet',
        auditor: form.auditor.trim() || 'Tim QA',
        notes: form.notes.trim(),
      };
      if (editingId) {
        await onUpdate(editingId, payload);
      } else {
        await onCreate(payload);
      }
      setFormOpen(false);
      setEditingId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan data Quality Assurance.');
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

  const handleExport = () => {
    downloadCSV(
      `rekapan-quality-assurance-${recapGrouping}.csv`,
      ['Periode', 'Jumlah Audit', 'Rata-rata Nilai QA', 'Nilai Min', 'Nilai Max', 'Predikat'],
      recapRows.map((r) => [
        recapGrouping === 'daily' ? r.key : formatMonthYearID(r.key),
        r.count,
        r.avg.toFixed(1),
        r.min.toFixed(1),
        r.max.toFixed(1),
        getScoreAssessment(r.avg).label,
      ])
    );
  };

  const overallGrade = getScoreAssessment(summary.avg);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Quality Assurance (QA)</h2>
          <p className="mt-1 text-sm text-slate-500">
            Input nilai audit Quality Assurance outlet, pemantauan standar operasional, dan rekapan skor QA.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            className="px-3.5 py-2 inline-flex items-center gap-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreateForm}
            className="px-4 py-2 inline-flex items-center gap-2 text-xs font-medium text-white bg-indigo-600 rounded-md hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Input Nilai QA
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 border-t-2 border-t-indigo-600 rounded-lg p-4">
          <div className="text-xs font-medium text-indigo-700">Rata-rata Nilai QA</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {formatScore(summary.avg)}
            </span>
            <span className={`text-xs font-semibold ${overallGrade.toneClass}`}>
              {overallGrade.label}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500">Skala 0 – 100</div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-emerald-600 rounded-lg p-4">
          <div className="text-xs font-medium text-emerald-700">Nilai QA Tertinggi</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatScore(summary.max)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Skor terbaik periode</div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-amber-500 rounded-lg p-4">
          <div className="text-xs font-medium text-amber-700">Nilai QA Terendah</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatScore(summary.min)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Perlu perhatian audit</div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-slate-600 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-700">Total Audit Tercatat</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {summary.count}
          </div>
          <div className="mt-1 text-xs text-slate-500">Laporan inspeksi QA</div>
        </div>
      </div>

      {/* Inline Create/Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-indigo-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingId ? 'Edit Nilai Quality Assurance' : 'Input Nilai Quality Assurance Baru'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-700"
              aria-label="Tutup formulir"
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
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Outlet</label>
              <select
                value={form.outlet}
                onChange={(e) => setForm({ ...form, outlet: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600"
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
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Tanggal Audit</label>
              <input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nilai QA (0–100)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="100"
                required
                placeholder="88.5"
                value={form.score}
                onChange={(e) => setForm({ ...form, score: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Area Audit QA</label>
              <select
                value={form.auditArea}
                onChange={(e) => setForm({ ...form, auditArea: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                {QA_AUDIT_AREAS.map((area) => (
                  <option key={area} value={area}>
                    {area}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Auditor / PIC</label>
              <input
                type="text"
                placeholder="Nama auditor QA"
                value={form.auditor}
                onChange={(e) => setForm({ ...form, auditor: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Catatan & Temuan Quality Assurance
            </label>
            <textarea
              rows={2}
              placeholder="Ringkasan hasil audit QA atau catatan perbaikan..."
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full p-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600"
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
              className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 rounded-md hover:bg-indigo-700 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Nilai QA'}
            </button>
          </div>
        </form>
      )}

      {/* Tabel Rekapan Quality Assurance */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-indigo-50/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Tabel Rekapan Nilai Quality Assurance
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Rekap nilai rata-rata, minimum, maksimum, dan predikat Quality Assurance per periode.
            </p>
          </div>
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-md self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setRecapGrouping('daily')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                recapGrouping === 'daily'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Harian
            </button>
            <button
              type="button"
              onClick={() => setRecapGrouping('monthly')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                recapGrouping === 'monthly'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bulanan
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Periode</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Jumlah Audit</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Rata-rata QA</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Min</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Max</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Predikat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {recapRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-sm text-slate-500">
                    Belum ada data Quality Assurance pada periode ini.
                  </td>
                </tr>
              ) : (
                recapRows.map((row) => {
                  const grade = getScoreAssessment(row.avg);
                  return (
                    <tr key={row.key} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {recapGrouping === 'daily' ? formatDateID(row.key) : formatMonthYearID(row.key)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {row.count}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-indigo-700">
                        {formatScore(row.avg)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatScore(row.min)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatScore(row.max)}
                      </td>
                      <td className={`py-2.5 px-4 text-xs font-semibold ${grade.toneClass}`}>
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

      {/* List Data Input Quality Assurance */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70">
          <h3 className="text-sm font-semibold text-slate-900">
            List Data Input Quality Assurance
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Riwayat nilai audit Quality Assurance per outlet.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Tanggal</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Outlet</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Area Audit</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Auditor</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Nilai QA</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Predikat</th>
                <th className="py-2.5 px-4">Catatan</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-sm text-slate-500">
                    Tidak ada data Quality Assurance yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredEntries.map((item) => {
                  const grade = getScoreAssessment(item.score);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {formatDateID(item.date)}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">
                        {item.outlet}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {item.auditArea}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {item.auditor}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-indigo-700 whitespace-nowrap">
                        {formatScore(item.score)}
                      </td>
                      <td className={`py-2.5 px-4 text-xs font-semibold whitespace-nowrap ${grade.toneClass}`}>
                        {grade.label}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 max-w-xs truncate">
                        {item.notes || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditForm(item)}
                            className="p-1.5 text-slate-500 hover:text-indigo-700 rounded hover:bg-indigo-50"
                            title="Edit"
                            aria-label={`Edit QA ${item.date}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                            title="Hapus"
                            aria-label={`Hapus QA ${item.date}`}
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Data Quality Assurance"
        description={
          deleteTarget
            ? `Hapus catatan QA tanggal ${formatDateID(deleteTarget.date)} (${deleteTarget.outlet})?`
            : ''
        }
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

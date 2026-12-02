import { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { PeriodFilter, SatisfactionEntry } from '../types/erp';
import { SATISFACTION_SOURCES } from '../types/erp';
import {
  downloadCSV,
  formatDateID,
  formatMonthYearID,
  formatNumber,
  formatScore,
  getScoreAssessment,
  getTodayIsoDate,
  matchesRecordFilter,
} from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

interface SatisfactionViewProps {
  entries: SatisfactionEntry[];
  outlets: string[];
  filter: PeriodFilter;
  onCreate: (payload: Omit<SatisfactionEntry, 'id' | 'createdAt'>) => Promise<void>;
  onUpdate: (
    id: string,
    payload: Partial<Omit<SatisfactionEntry, 'id' | 'createdAt'>>
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const EMPTY_FORM = {
  outlet: '',
  date: getTodayIsoDate(),
  score: '',
  respondents: '1',
  source: SATISFACTION_SOURCES[0],
  notes: '',
};

export function SatisfactionView({
  entries,
  outlets,
  filter,
  onCreate,
  onUpdate,
  onDelete,
}: SatisfactionViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [recapGrouping, setRecapGrouping] = useState<'daily' | 'monthly'>('daily');
  const [deleteTarget, setDeleteTarget] = useState<SatisfactionEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredEntries = useMemo(() => {
    const q = filter.search.trim().toLowerCase();
    return entries
      .filter((s) => matchesRecordFilter(s.date, s.outlet, filter))
      .filter((s) => {
        if (!q) return true;
        return (
          s.outlet.toLowerCase().includes(q) ||
          s.source.toLowerCase().includes(q) ||
          s.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [entries, filter]);

  const summary = useMemo(() => {
    if (filteredEntries.length === 0) {
      return {
        avgScore: null as number | null,
        totalRespondents: 0,
        maxScore: null as number | null,
        count: 0,
      };
    }
    const totalRespondents = filteredEntries.reduce((acc, s) => acc + s.respondents, 0);
    const weightedSum = filteredEntries.reduce(
      (acc, s) => acc + s.score * Math.max(1, s.respondents),
      0
    );
    const weightBase = filteredEntries.reduce((acc, s) => acc + Math.max(1, s.respondents), 0);
    const maxScore = Math.max(...filteredEntries.map((s) => s.score));
    return {
      avgScore: weightBase > 0 ? weightedSum / weightBase : null,
      totalRespondents,
      maxScore,
      count: filteredEntries.length,
    };
  }, [filteredEntries]);

  const recapRows = useMemo(() => {
    const map = new Map<
      string,
      { key: string; count: number; respondents: number; weightedSum: number; weightBase: number }
    >();
    for (const item of filteredEntries) {
      const key = recapGrouping === 'daily' ? item.date : item.date.slice(0, 7);
      const curr = map.get(key) ?? {
        key,
        count: 0,
        respondents: 0,
        weightedSum: 0,
        weightBase: 0,
      };
      const w = Math.max(1, item.respondents);
      curr.count += 1;
      curr.respondents += item.respondents;
      curr.weightedSum += item.score * w;
      curr.weightBase += w;
      map.set(key, curr);
    }
    return Array.from(map.values())
      .map((r) => ({
        key: r.key,
        count: r.count,
        respondents: r.respondents,
        avgScore: r.weightBase > 0 ? r.weightedSum / r.weightBase : 0,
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

  const openEditForm = (item: SatisfactionEntry) => {
    setEditingId(item.id);
    setForm({
      outlet: item.outlet,
      date: item.date,
      score: String(item.score),
      respondents: String(item.respondents),
      source: item.source,
      notes: item.notes,
    });
    setErrorMsg('');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const scoreNum = Number(form.score);
    const respNum = Number(form.respondents || 1);
    if (!form.outlet.trim()) {
      setErrorMsg('Outlet wajib dipilih. Tambahkan outlet terlebih dahulu di Filter Bar atas.');
      return;
    }
    if (!form.date) {
      setErrorMsg('Tanggal wajib diisi.');
      return;
    }
    if (!Number.isFinite(scoreNum) || scoreNum < 0 || scoreNum > 100) {
      setErrorMsg('Nilai Satisfaction harus antara 0 hingga 100.');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const payload = {
        outlet: form.outlet,
        date: form.date,
        score: scoreNum,
        respondents: Number.isFinite(respNum) && respNum >= 0 ? Math.round(respNum) : 1,
        source: form.source,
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
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan data Satisfaction.');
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
      `rekapan-satisfaction-${recapGrouping}.csv`,
      ['Periode', 'Entri', 'Total Responden', 'Rata-rata Satisfaction (%)', 'Kategori'],
      recapRows.map((r) => [
        recapGrouping === 'daily' ? r.key : formatMonthYearID(r.key),
        r.count,
        r.respondents,
        r.avgScore.toFixed(1),
        getScoreAssessment(r.avgScore).label,
      ])
    );
  };

  const overallGrade = getScoreAssessment(summary.avgScore);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Guest Satisfaction</h2>
          <p className="mt-1 text-sm text-slate-500">
            Pencatatan indeks kepuasan tamu (Customer Satisfaction), jumlah responden, dan tabel rekapan kepuasan.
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
            className="px-4 py-2 inline-flex items-center gap-2 text-xs font-medium text-white bg-rose-600 rounded-md hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Input Satisfaction
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 border-t-2 border-t-rose-600 rounded-lg p-4">
          <div className="text-xs font-medium text-rose-700">Indeks Satisfaction</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {summary.avgScore !== null ? `${formatScore(summary.avgScore)}%` : '—'}
            </span>
            <span className={`text-xs font-semibold ${overallGrade.toneClass}`}>
              {overallGrade.label}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500">Rata-rata tertimbang responden</div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-emerald-600 rounded-lg p-4">
          <div className="text-xs font-medium text-emerald-700">Skor Tertinggi</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {summary.maxScore !== null ? `${formatScore(summary.maxScore)}%` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Capaian kepuasan puncak</div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-blue-600 rounded-lg p-4">
          <div className="text-xs font-medium text-blue-700">Total Responden</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatNumber(summary.totalRespondents)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Tamu yang memberi feedback</div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-slate-600 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-700">Jumlah Laporan</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {summary.count}
          </div>
          <div className="mt-1 text-xs text-slate-500">Entri survei tercatat</div>
        </div>
      </div>

      {/* Inline Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-rose-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingId ? 'Edit Data Satisfaction' : 'Input Nilai Satisfaction Baru'}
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
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-rose-600"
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
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Tanggal</label>
              <input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-rose-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nilai Satisfaction (0–100%)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="100"
                required
                placeholder="92.5"
                value={form.score}
                onChange={(e) => setForm({ ...form, score: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-rose-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Jumlah Responden
              </label>
              <input
                type="number"
                min="1"
                required
                value={form.respondents}
                onChange={(e) => setForm({ ...form, respondents: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-rose-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Sumber Survey</label>
              <select
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-rose-600"
              >
                {SATISFACTION_SOURCES.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Ringkasan Feedback / Catatan Tamu
            </label>
            <textarea
              rows={2}
              placeholder="Catatan masukan tamu terkait pelayanan, kecepatan sajian, atau suasana..."
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full p-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-rose-600"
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
              className="px-4 py-2 text-xs font-medium text-white bg-rose-600 rounded-md hover:bg-rose-700 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Satisfaction'}
            </button>
          </div>
        </form>
      )}

      {/* Tabel Rekapan Satisfaction */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-rose-50/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Tabel Rekapan Satisfaction</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Rekap indeks kepuasan tamu dan jumlah responden per periode.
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
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Entri</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Total Responden</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Rata-rata Satisfaction</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Kategori</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {recapRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-sm text-slate-500">
                    Belum ada data Satisfaction pada periode ini.
                  </td>
                </tr>
              ) : (
                recapRows.map((row) => {
                  const grade = getScoreAssessment(row.avgScore);
                  return (
                    <tr key={row.key} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {recapGrouping === 'daily' ? formatDateID(row.key) : formatMonthYearID(row.key)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {row.count}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatNumber(row.respondents)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-rose-700">
                        {formatScore(row.avgScore)}%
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

      {/* List Data Input Satisfaction */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70">
          <h3 className="text-sm font-semibold text-slate-900">List Data Input Satisfaction</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Daftar riwayat nilai kepuasan tamu berdasarkan sumber feedback.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Tanggal</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Outlet</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Sumber</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Responden</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Skor (%)</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Kategori</th>
                <th className="py-2.5 px-4">Catatan</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-sm text-slate-500">
                    Tidak ada data Satisfaction yang sesuai filter.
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
                        {item.source}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                        {formatNumber(item.respondents)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-rose-700">
                        {formatScore(item.score)}%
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
                            className="p-1.5 text-slate-500 hover:text-rose-700 rounded hover:bg-rose-50"
                            title="Edit"
                            aria-label={`Edit Satisfaction ${item.date}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                            title="Hapus"
                            aria-label={`Hapus Satisfaction ${item.date}`}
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
        title="Hapus Data Satisfaction"
        description={
          deleteTarget
            ? `Hapus data satisfaction tanggal ${formatDateID(deleteTarget.date)} (${deleteTarget.outlet})?`
            : ''
        }
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

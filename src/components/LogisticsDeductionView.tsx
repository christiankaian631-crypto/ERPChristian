import { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { DailyRevenue, LogisticsDeductionEntry, PeriodFilter } from '../types/erp';
import { LOGISTICS_DEDUCTION_CATEGORIES } from '../types/erp';
import {
  downloadCSV,
  formatDateID,
  formatIDR,
  formatMonthYearID,
  formatPercent,
  getTodayIsoDate,
  matchesRecordFilter,
} from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

interface LogisticsDeductionViewProps {
  deductions: LogisticsDeductionEntry[];
  revenues: DailyRevenue[];
  outlets: string[];
  filter: PeriodFilter;
  onCreate: (payload: Omit<LogisticsDeductionEntry, 'id' | 'createdAt'>) => Promise<void>;
  onUpdate: (
    id: string,
    payload: Partial<Omit<LogisticsDeductionEntry, 'id' | 'createdAt'>>
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const EMPTY_FORM = {
  outlet: '',
  date: getTodayIsoDate(),
  itemName: '',
  category: LOGISTICS_DEDUCTION_CATEGORIES[0],
  refNumber: '',
  amount: '',
  notes: '',
};

export function LogisticsDeductionView({
  deductions,
  revenues,
  outlets,
  filter,
  onCreate,
  onUpdate,
  onDelete,
}: LogisticsDeductionViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [recapGrouping, setRecapGrouping] = useState<'daily' | 'monthly'>('daily');
  const [deleteTarget, setDeleteTarget] = useState<LogisticsDeductionEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const periodRevenues = useMemo(
    () => revenues.filter((r) => matchesRecordFilter(r.date, r.outlet, filter)),
    [revenues, filter]
  );

  const filteredDeductions = useMemo(() => {
    const q = filter.search.trim().toLowerCase();
    return deductions
      .filter((d) => matchesRecordFilter(d.date, d.outlet, filter))
      .filter((d) => {
        if (!q) return true;
        return (
          d.outlet.toLowerCase().includes(q) ||
          d.itemName.toLowerCase().includes(q) ||
          d.category.toLowerCase().includes(q) ||
          d.refNumber.toLowerCase().includes(q) ||
          d.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [deductions, filter]);

  const summary = useMemo(() => {
    const totalAmount = filteredDeductions.reduce((acc, d) => acc + d.amount, 0);
    const totalRevenue = periodRevenues.reduce((acc, r) => acc + r.revenue, 0);
    const ratio = totalRevenue > 0 ? (totalAmount / totalRevenue) * 100 : null;
    const avgPerEntry = filteredDeductions.length > 0 ? totalAmount / filteredDeductions.length : 0;
    return {
      totalAmount,
      totalRevenue,
      ratio,
      avgPerEntry,
      count: filteredDeductions.length,
    };
  }, [filteredDeductions, periodRevenues]);

  const recapRows = useMemo(() => {
    const map = new Map<string, { key: string; count: number; amount: number; revenue: number }>();
    const ensure = (key: string) => {
      let row = map.get(key);
      if (!row) {
        row = { key, count: 0, amount: 0, revenue: 0 };
        map.set(key, row);
      }
      return row;
    };

    for (const d of filteredDeductions) {
      const key = recapGrouping === 'daily' ? d.date : d.date.slice(0, 7);
      const row = ensure(key);
      row.count += 1;
      row.amount += d.amount;
    }

    for (const r of periodRevenues) {
      const key = recapGrouping === 'daily' ? r.date : r.date.slice(0, 7);
      ensure(key).revenue += r.revenue;
    }

    return Array.from(map.values())
      .map((row) => ({
        ...row,
        ratio: row.revenue > 0 ? (row.amount / row.revenue) * 100 : null,
      }))
      .sort((a, b) => b.key.localeCompare(a.key));
  }, [filteredDeductions, periodRevenues, recapGrouping]);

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

  const openEditForm = (item: LogisticsDeductionEntry) => {
    setEditingId(item.id);
    setForm({
      outlet: item.outlet,
      date: item.date,
      itemName: item.itemName,
      category: item.category,
      refNumber: item.refNumber,
      amount: String(item.amount),
      notes: item.notes,
    });
    setErrorMsg('');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(form.amount);
    if (!form.outlet.trim()) {
      setErrorMsg('Outlet wajib dipilih. Tambahkan outlet terlebih dahulu di Filter Bar atas.');
      return;
    }
    if (!form.date || !form.itemName.trim()) {
      setErrorMsg('Tanggal dan Item/Keterangan Potongan wajib diisi.');
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum < 0) {
      setErrorMsg('Nilai Potongan Logistik harus berupa angka 0 atau lebih.');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const payload = {
        outlet: form.outlet,
        date: form.date,
        itemName: form.itemName.trim(),
        category: form.category,
        refNumber: form.refNumber.trim(),
        amount: amountNum,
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
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan data Potongan Logistik.');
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
      `rekapan-potongan-logistik-${recapGrouping}.csv`,
      ['Periode', 'Entri Potongan', 'Nilai Potongan Logistik (IDR)', 'Revenue (IDR)', 'Rasio / Revenue (%)'],
      recapRows.map((r) => [
        recapGrouping === 'daily' ? r.key : formatMonthYearID(r.key),
        r.count,
        r.amount,
        r.revenue,
        r.ratio !== null ? r.ratio.toFixed(2) : 'N/A',
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Nilai Potongan Logistik</h2>
          <p className="mt-1 text-sm text-slate-500">
            Pencatatan potongan pengiriman logistik, selisih stok, retur barang rusak, beserta tabel rekapan dan rasio terhadap Revenue.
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
            className="px-4 py-2 inline-flex items-center gap-2 text-xs font-medium text-white bg-orange-600 rounded-md hover:bg-orange-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Input Potongan Logistik
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 border-t-2 border-t-orange-600 rounded-lg p-4">
          <div className="text-xs font-medium text-orange-700">Total Potongan Logistik</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatIDR(summary.totalAmount)}
          </div>
          <div className="mt-1 text-xs text-slate-500">{summary.count} transaksi tercatat</div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-emerald-600 rounded-lg p-4">
          <div className="text-xs font-medium text-emerald-700">Revenue Periode</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatIDR(summary.totalRevenue)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Basis pembanding rasio</div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-amber-500 rounded-lg p-4">
          <div className="text-xs font-medium text-amber-700">Rasio Potongan / Revenue</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatPercent(summary.ratio)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Persentase potongan logistik</div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-slate-600 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-700">Rata-rata / Kasus</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatIDR(summary.avgPerEntry)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Nilai rata-rata per entri</div>
        </div>
      </div>

      {/* Inline Create/Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-orange-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingId ? 'Edit Nilai Potongan Logistik' : 'Input Nilai Potongan Logistik Baru'}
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
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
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
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Kategori Potongan</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
              >
                {LOGISTICS_DEDUCTION_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">No. SJ / Ref</label>
              <input
                type="text"
                placeholder="Misal: SJ-LOG-001"
                value={form.refNumber}
                onChange={(e) => setForm({ ...form, refNumber: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nilai Potongan (IDR)
              </label>
              <input
                type="number"
                min="0"
                required
                placeholder="0"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Item / Deskripsi Potongan Logistik
              </label>
              <input
                type="text"
                required
                placeholder="Misal: Selisih pengiriman bahan baku daging / kemasan rusak"
                value={form.itemName}
                onChange={(e) => setForm({ ...form, itemName: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Keterangan</label>
              <input
                type="text"
                placeholder="Keterangan tambahan atau berita acara..."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>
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
              className="px-4 py-2 text-xs font-medium text-white bg-orange-600 rounded-md hover:bg-orange-700 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Potongan'}
            </button>
          </div>
        </form>
      )}

      {/* Tabel Rekapan Potongan Logistik */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-orange-50/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Tabel Rekapan Nilai Potongan Logistik
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Akumulasi nilai potongan logistik per periode dibandingkan dengan Revenue.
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
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Potongan Logistik</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Revenue</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Rasio / Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {recapRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-sm text-slate-500">
                    Belum ada data Potongan Logistik pada periode ini.
                  </td>
                </tr>
              ) : (
                recapRows.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {recapGrouping === 'daily' ? formatDateID(row.key) : formatMonthYearID(row.key)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                      {row.count}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-orange-700 whitespace-nowrap">
                      {formatIDR(row.amount)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                      {formatIDR(row.revenue)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      {formatPercent(row.ratio)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {recapRows.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                  <td className="py-3 px-4">Total</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{summary.count}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-orange-700">
                    {formatIDR(summary.totalAmount)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                    {formatIDR(summary.totalRevenue)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatPercent(summary.ratio)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* List Data Input Potongan Logistik */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70">
          <h3 className="text-sm font-semibold text-slate-900">List Data Input Potongan Logistik</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Daftar detail potongan logistik per tanggal dan outlet.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Tanggal</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Outlet</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Kategori</th>
                <th className="py-2.5 px-4">Item / Deskripsi</th>
                <th className="py-2.5 px-4 whitespace-nowrap">No. Ref</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Nilai Potongan</th>
                <th className="py-2.5 px-4">Catatan</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredDeductions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-sm text-slate-500">
                    Tidak ada data Potongan Logistik yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredDeductions.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                      {formatDateID(item.date)}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">
                      {item.outlet}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {item.category}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-slate-900">
                      {item.itemName}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {item.refNumber || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-orange-700 whitespace-nowrap">
                      {formatIDR(item.amount)}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 max-w-xs truncate">
                      {item.notes || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditForm(item)}
                          className="p-1.5 text-slate-500 hover:text-orange-700 rounded hover:bg-orange-50"
                          title="Edit"
                          aria-label={`Edit potongan ${item.itemName}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                          title="Hapus"
                          aria-label={`Hapus potongan ${item.itemName}`}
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
        title="Hapus Data Potongan Logistik"
        description={
          deleteTarget
            ? `Hapus data potongan "${deleteTarget.itemName}" sebesar ${formatIDR(deleteTarget.amount)}?`
            : ''
        }
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

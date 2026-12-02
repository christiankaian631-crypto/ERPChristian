import { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { CityLedgerEntry, CityLedgerStatus, PeriodFilter } from '../types/erp';
import { CITY_LEDGER_STATUSES } from '../types/erp';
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

interface CityLedgerViewProps {
  entries: CityLedgerEntry[];
  outlets: string[];
  filter: PeriodFilter;
  onCreate: (payload: Omit<CityLedgerEntry, 'id' | 'createdAt'>) => Promise<void>;
  onUpdate: (
    id: string,
    payload: Partial<Omit<CityLedgerEntry, 'id' | 'createdAt'>>
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const EMPTY_FORM: {
  outlet: string;
  date: string;
  companyName: string;
  invoiceNumber: string;
  dueDate: string;
  amount: string;
  status: CityLedgerStatus;
  notes: string;
} = {
  outlet: '',
  date: getTodayIsoDate(),
  companyName: '',
  invoiceNumber: '',
  dueDate: '',
  amount: '',
  status: 'Open',
  notes: '',
};

function getStatusTone(status: CityLedgerStatus): string {
  if (status === 'Lunas') return 'text-emerald-700';
  if (status === 'Sebagian') return 'text-amber-700';
  return 'text-red-700';
}

export function CityLedgerView({
  entries,
  outlets,
  filter,
  onCreate,
  onUpdate,
  onDelete,
}: CityLedgerViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [recapGrouping, setRecapGrouping] = useState<'daily' | 'monthly'>('daily');
  const [statusFilter, setStatusFilter] = useState<'ALL' | CityLedgerStatus>('ALL');
  const [deleteTarget, setDeleteTarget] = useState<CityLedgerEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const periodEntries = useMemo(() => {
    const q = filter.search.trim().toLowerCase();
    return entries
      .filter((c) => matchesRecordFilter(c.date, c.outlet, filter))
      .filter((c) => {
        if (!q) return true;
        return (
          c.outlet.toLowerCase().includes(q) ||
          c.companyName.toLowerCase().includes(q) ||
          c.invoiceNumber.toLowerCase().includes(q) ||
          c.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [entries, filter]);

  const filteredList = useMemo(() => {
    return periodEntries.filter((c) => statusFilter === 'ALL' || c.status === statusFilter);
  }, [periodEntries, statusFilter]);

  const summary = useMemo(() => {
    const total = periodEntries.reduce((acc, c) => acc + c.amount, 0);
    const settled = periodEntries
      .filter((c) => c.status === 'Lunas')
      .reduce((acc, c) => acc + c.amount, 0);
    const outstanding = total - settled;
    const collectionRate = total > 0 ? (settled / total) * 100 : null;
    return {
      total,
      settled,
      outstanding,
      collectionRate,
      count: periodEntries.length,
    };
  }, [periodEntries]);

  const recapRows = useMemo(() => {
    const map = new Map<
      string,
      { key: string; count: number; total: number; settled: number; outstanding: number }
    >();
    for (const item of periodEntries) {
      const key = recapGrouping === 'daily' ? item.date : item.date.slice(0, 7);
      const curr = map.get(key) ?? { key, count: 0, total: 0, settled: 0, outstanding: 0 };
      curr.count += 1;
      curr.total += item.amount;
      if (item.status === 'Lunas') {
        curr.settled += item.amount;
      } else {
        curr.outstanding += item.amount;
      }
      map.set(key, curr);
    }
    return Array.from(map.values())
      .map((r) => ({
        ...r,
        collectionRate: r.total > 0 ? (r.settled / r.total) * 100 : null,
      }))
      .sort((a, b) => b.key.localeCompare(a.key));
  }, [periodEntries, recapGrouping]);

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

  const openEditForm = (item: CityLedgerEntry) => {
    setEditingId(item.id);
    setForm({
      outlet: item.outlet,
      date: item.date,
      companyName: item.companyName,
      invoiceNumber: item.invoiceNumber,
      dueDate: item.dueDate,
      amount: String(item.amount),
      status: item.status,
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
    if (!form.date || !form.companyName.trim()) {
      setErrorMsg('Tanggal dan Nama Perusahaan/Klien wajib diisi.');
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum < 0) {
      setErrorMsg('Nominal City Ledger harus berupa angka 0 atau lebih.');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const payload = {
        outlet: form.outlet,
        date: form.date,
        companyName: form.companyName.trim(),
        invoiceNumber: form.invoiceNumber.trim(),
        dueDate: form.dueDate,
        amount: amountNum,
        status: form.status,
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
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan data City Ledger.');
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
      `rekapan-city-ledger-${recapGrouping}.csv`,
      ['Periode', 'Transaksi', 'Total City Ledger (IDR)', 'Lunas (IDR)', 'Belum Lunas (IDR)', '% Tertagih'],
      recapRows.map((r) => [
        recapGrouping === 'daily' ? r.key : formatMonthYearID(r.key),
        r.count,
        r.total,
        r.settled,
        r.outstanding,
        r.collectionRate !== null ? r.collectionRate.toFixed(1) : '0.0',
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">City Ledger</h2>
          <p className="mt-1 text-sm text-slate-500">
            Pencatatan tagihan City Ledger (corporate, event, & piutang tamu), status pelunasan, dan tabel rekapan.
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
            className="px-4 py-2 inline-flex items-center gap-2 text-xs font-medium text-white bg-sky-600 rounded-md hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Input City Ledger
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 border-t-2 border-t-sky-600 rounded-lg p-4">
          <div className="text-xs font-medium text-sky-700">Total City Ledger</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatIDR(summary.total)}
          </div>
          <div className="mt-1 text-xs text-slate-500">{summary.count} invoice tercatat</div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-emerald-600 rounded-lg p-4">
          <div className="text-xs font-medium text-emerald-700">Sudah Lunas</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatIDR(summary.settled)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Tingkat tertagih {formatPercent(summary.collectionRate, 1)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-red-600 rounded-lg p-4">
          <div className="text-xs font-medium text-red-700">Belum Lunas (Outstanding)</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatIDR(summary.outstanding)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Status Open / Sebagian</div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-slate-600 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-700">Invoice Aktif (Open)</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {periodEntries.filter((c) => c.status !== 'Lunas').length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Menunggu pelunasan</div>
        </div>
      </div>

      {/* Inline Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-sky-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingId ? 'Edit Data City Ledger' : 'Input City Ledger Baru'}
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
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-600"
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
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Tanggal Transaksi</label>
              <input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Perusahaan / Klien
              </label>
              <input
                type="text"
                required
                placeholder="Nama perusahaan / tamu"
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">No. Invoice / Ref</label>
              <input
                type="text"
                placeholder="INV-CL-001"
                value={form.invoiceNumber}
                onChange={(e) => setForm({ ...form, invoiceNumber: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nominal City Ledger (IDR)
              </label>
              <input
                type="number"
                min="0"
                required
                placeholder="0"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Jatuh Tempo</label>
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Status Tagihan</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as CityLedgerStatus })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-600"
              >
                {CITY_LEDGER_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Keterangan</label>
              <input
                type="text"
                placeholder="Catatan event / termin pembayaran..."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-600"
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
              className="px-4 py-2 text-xs font-medium text-white bg-sky-600 rounded-md hover:bg-sky-700 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan City Ledger'}
            </button>
          </div>
        </form>
      )}

      {/* Tabel Rekapan City Ledger */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-sky-50/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Tabel Rekapan City Ledger</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Rekap nilai tagihan City Ledger, nominal lunas, dan piutang berjalan per periode.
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
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Invoice</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Total City Ledger</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Lunas</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Outstanding</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">% Tertagih</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {recapRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-sm text-slate-500">
                    Belum ada data City Ledger pada periode ini.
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
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-sky-700 whitespace-nowrap">
                      {formatIDR(row.total)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                      {formatIDR(row.settled)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-700 whitespace-nowrap">
                      {formatIDR(row.outstanding)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      {formatPercent(row.collectionRate, 1)}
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
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-sky-700">
                    {formatIDR(summary.total)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                    {formatIDR(summary.settled)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">
                    {formatIDR(summary.outstanding)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatPercent(summary.collectionRate, 1)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* List Data Input City Ledger */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">List Data Input City Ledger</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Daftar tagihan City Ledger dan pembaruan status pelunasan.
            </p>
          </div>
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-md self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap ${
                statusFilter === 'ALL'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua
            </button>
            {CITY_LEDGER_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Tanggal</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Outlet</th>
                <th className="py-2.5 px-4">Perusahaan / Klien</th>
                <th className="py-2.5 px-4 whitespace-nowrap">No. Invoice</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Jatuh Tempo</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Nominal</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredList.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-sm text-slate-500">
                    Tidak ada data City Ledger yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredList.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                      {formatDateID(item.date)}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">
                      {item.outlet}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-slate-900">
                      {item.companyName}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {item.invoiceNumber || '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {item.dueDate ? formatDateID(item.dueDate) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-sky-700 whitespace-nowrap">
                      {formatIDR(item.amount)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <select
                        value={item.status}
                        onChange={(e) =>
                          onUpdate(item.id, { status: e.target.value as CityLedgerStatus })
                        }
                        aria-label={`Status ${item.companyName}`}
                        className={`h-7 px-2 text-xs font-medium bg-white border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-sky-600 ${getStatusTone(
                          item.status
                        )}`}
                      >
                        {CITY_LEDGER_STATUSES.map((st) => (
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
                          className="p-1.5 text-slate-500 hover:text-sky-700 rounded hover:bg-sky-50"
                          title="Edit"
                          aria-label={`Edit City Ledger ${item.companyName}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                          title="Hapus"
                          aria-label={`Hapus City Ledger ${item.companyName}`}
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
        title="Hapus Data City Ledger"
        description={
          deleteTarget
            ? `Hapus tagihan City Ledger "${deleteTarget.companyName}" sebesar ${formatIDR(deleteTarget.amount)}?`
            : ''
        }
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

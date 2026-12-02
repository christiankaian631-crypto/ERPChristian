import { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { DailyRevenue, PeriodFilter } from '../types/erp';
import {
  downloadCSV,
  formatDateID,
  formatIDR,
  formatMonthYearID,
  formatNumber,
  formatPercent,
  matchesRecordFilter,
} from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

interface DailyRevenueViewProps {
  revenues: DailyRevenue[];
  outlets: string[];
  filter: PeriodFilter;
  onCreate: (payload: Omit<DailyRevenue, 'id' | 'createdAt'>) => Promise<void>;
  onUpdate: (id: string, payload: Omit<DailyRevenue, 'id' | 'createdAt'>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const EMPTY_FORM = {
  outlet: '',
  date: '2026-12-01',
  revenue: '',
  cover: '',
  discount: '0',
  notes: '',
};

export function DailyRevenueView({
  revenues,
  outlets,
  filter,
  onCreate,
  onUpdate,
  onDelete,
}: DailyRevenueViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [recapGrouping, setRecapGrouping] = useState<'daily' | 'monthly'>('daily');
  const [deleteTarget, setDeleteTarget] = useState<DailyRevenue | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredRevenues = useMemo(() => {
    const q = filter.search.trim().toLowerCase();
    return revenues
      .filter((r) => matchesRecordFilter(r.date, r.outlet, filter))
      .filter((r) => {
        if (!q) return true;
        return (
          r.date.includes(q) ||
          r.outlet.toLowerCase().includes(q) ||
          r.notes.toLowerCase().includes(q) ||
          String(r.revenue).includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [revenues, filter]);

  const totals = useMemo(() => {
    const revenue = filteredRevenues.reduce((acc, r) => acc + r.revenue, 0);
    const cover = filteredRevenues.reduce((acc, r) => acc + r.cover, 0);
    const discount = filteredRevenues.reduce((acc, r) => acc + r.discount, 0);
    const avgPerCover = cover > 0 ? revenue / cover : 0;
    const discountRate = revenue > 0 ? (discount / revenue) * 100 : null;
    return { revenue, cover, discount, avgPerCover, discountRate };
  }, [filteredRevenues]);

  const recapRows = useMemo(() => {
    const map = new Map<
      string,
      { key: string; count: number; revenue: number; cover: number; discount: number }
    >();
    for (const r of filteredRevenues) {
      const key = recapGrouping === 'daily' ? r.date : r.date.slice(0, 7);
      const curr = map.get(key) ?? { key, count: 0, revenue: 0, cover: 0, discount: 0 };
      curr.count += 1;
      curr.revenue += r.revenue;
      curr.cover += r.cover;
      curr.discount += r.discount;
      map.set(key, curr);
    }
    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }, [filteredRevenues, recapGrouping]);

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

  const openEditForm = (item: DailyRevenue) => {
    setEditingId(item.id);
    setForm({
      outlet: item.outlet,
      date: item.date,
      revenue: String(item.revenue),
      cover: String(item.cover),
      discount: String(item.discount),
      notes: item.notes,
    });
    setErrorMsg('');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const revNum = Number(form.revenue);
    const covNum = Number(form.cover);
    const discNum = Number(form.discount || 0);

    if (!form.outlet.trim()) {
      setErrorMsg('Outlet wajib dipilih. Tambahkan outlet terlebih dahulu di Filter Bar atas.');
      return;
    }
    if (!form.date) {
      setErrorMsg('Tanggal wajib diisi.');
      return;
    }
    if (!Number.isFinite(revNum) || revNum < 0) {
      setErrorMsg('Nominal Revenue harus berupa angka yang valid.');
      return;
    }
    if (!Number.isFinite(covNum) || covNum < 0) {
      setErrorMsg('Jumlah Cover harus berupa angka 0 atau lebih.');
      return;
    }
    if (!Number.isFinite(discNum) || discNum < 0) {
      setErrorMsg('Nominal Discount tidak boleh negatif.');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const payload = {
        outlet: form.outlet,
        date: form.date,
        revenue: revNum,
        cover: Math.round(covNum),
        discount: discNum,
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
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan data.');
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

  const handleExportRecap = () => {
    const headers = [
      'Periode',
      'Jumlah Entri',
      'Revenue (IDR)',
      'Cover (Pax)',
      'Discount (IDR)',
      'Rasio Discount (%)',
      'Avg Revenue / Cover (IDR)',
    ];
    const rows = recapRows.map((row) => [
      recapGrouping === 'daily' ? row.key : formatMonthYearID(row.key),
      row.count,
      row.revenue,
      row.cover,
      row.discount,
      row.revenue > 0 ? ((row.discount / row.revenue) * 100).toFixed(2) : '0.00',
      row.cover > 0 ? Math.round(row.revenue / row.cover) : 0,
    ]);
    downloadCSV(`rekapan-daily-revenue-${recapGrouping}.csv`, headers, rows);
  };

  const previewRev = Number(form.revenue) || 0;
  const previewCov = Number(form.cover) || 0;
  const previewDisc = Number(form.discount) || 0;

  return (
    <div className="space-y-6">
      {/* Header Action Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Daily Revenue
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Pencatatan harian omzet (Revenue), jumlah tamu (Cover), dan potongan (Discount) beserta tabel rekapan.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportRecap}
            className="px-3.5 py-2 inline-flex items-center gap-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreateForm}
            className="px-4 py-2 inline-flex items-center gap-2 text-xs font-medium text-white bg-emerald-600 rounded-md hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Input Daily Revenue
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 border-t-2 border-t-emerald-600 rounded-lg p-4">
          <div className="text-xs font-medium text-emerald-700">Total Revenue</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatIDR(totals.revenue)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {filteredRevenues.length} entri tercatat
          </div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-teal-600 rounded-lg p-4">
          <div className="text-xs font-medium text-teal-700">Total Cover</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatNumber(totals.cover)} <span className="text-sm font-sans font-normal text-slate-500">pax</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Rata-rata {filteredRevenues.length > 0 ? formatNumber(totals.cover / filteredRevenues.length) : 0} pax / entri
          </div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-amber-500 rounded-lg p-4">
          <div className="text-xs font-medium text-amber-700">Total Discount</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatIDR(totals.discount)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {formatPercent(totals.discountRate)} terhadap revenue
          </div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-blue-600 rounded-lg p-4">
          <div className="text-xs font-medium text-blue-700">Rata-rata / Cover</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatIDR(totals.avgPerCover)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Average check per tamu
          </div>
        </div>
      </div>

      {/* Inline Input / Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingId ? 'Edit Data Daily Revenue' : 'Input Data Daily Revenue Baru'}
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
                Tanggal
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
                Revenue (Rp)
              </label>
              <input
                type="number"
                required
                min={0}
                step={1000}
                placeholder="24500000"
                value={form.revenue}
                onChange={(e) => setForm({ ...form, revenue: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Cover (Jumlah Tamu)
              </label>
              <input
                type="number"
                required
                min={0}
                step={1}
                placeholder="150"
                value={form.cover}
                onChange={(e) => setForm({ ...form, cover: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Discount (Rp)
              </label>
              <input
                type="number"
                required
                min={0}
                step={500}
                placeholder="500000"
                value={form.discount}
                onChange={(e) => setForm({ ...form, discount: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-end">
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Catatan Operasional (Opsional)
              </label>
              <input
                type="text"
                placeholder="Contoh: Promo akhir pekan, reservasi corporate, dsb."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center justify-between lg:justify-end gap-4 text-xs text-slate-500">
              <span>
                Est. Avg/Cover:{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {previewCov > 0 ? formatIDR(previewRev / previewCov) : 'Rp 0'}
                </strong>
                {' · '}
                Disc:{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {previewRev > 0 ? formatPercent((previewDisc / previewRev) * 100) : '0.00%'}
                </strong>
              </span>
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
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Data'}
            </button>
          </div>
        </form>
      )}

      {/* Tabel Rekapan Daily Revenue */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-slate-200 bg-emerald-50/40">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Tabel Rekapan Daily Revenue
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ringkasan akumulasi Revenue, Cover, Discount, dan rata-rata per tamu.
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
              Rekap Harian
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
              Rekap Bulanan
            </button>
          </div>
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
              {recapRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-sm text-slate-500">
                    Tidak ada data Daily Revenue pada filter periode ini.{' '}
                    <button
                      type="button"
                      onClick={openCreateForm}
                      className="text-blue-700 font-medium hover:underline"
                    >
                      Input data pertama
                    </button>
                  </td>
                </tr>
              ) : (
                recapRows.map((row) => {
                  const discPct = row.revenue > 0 ? (row.discount / row.revenue) * 100 : null;
                  const avg = row.cover > 0 ? row.revenue / row.cover : 0;
                  return (
                    <tr key={row.key} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {recapGrouping === 'daily'
                          ? formatDateID(row.key)
                          : formatMonthYearID(row.key)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {row.count}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                        {formatIDR(row.revenue)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatNumber(row.cover)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatIDR(row.discount)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {formatPercent(discPct)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                        {formatIDR(avg)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {recapRows.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                  <td className="py-3 px-4">Grand Total</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {filteredRevenues.length}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatIDR(totals.revenue)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatNumber(totals.cover)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatIDR(totals.discount)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatPercent(totals.discountRate)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatIDR(totals.avgPerCover)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* List Data Input Daily Revenue */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              List Data Input Daily Revenue
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Daftar lengkap entri transaksi harian yang dapat diedit atau dihapus.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {filteredRevenues.length} baris
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Tanggal</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Outlet</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Revenue</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Cover</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Discount</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Avg / Cover</th>
                <th className="py-2.5 px-4">Catatan</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredRevenues.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-sm text-slate-500">
                    Belum ada baris data untuk filter yang dipilih.
                  </td>
                </tr>
              ) : (
                filteredRevenues.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                      {formatDateID(item.date)}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {item.outlet}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {formatIDR(item.revenue)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatNumber(item.cover)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatIDR(item.discount)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {item.cover > 0 ? formatIDR(item.revenue / item.cover) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 max-w-xs truncate">
                      {item.notes || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditForm(item)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
                          title="Edit entri"
                          aria-label="Edit entri"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                          title="Hapus entri"
                          aria-label="Hapus entri"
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
        title="Hapus Data Daily Revenue?"
        description={
          deleteTarget
            ? `Data tanggal ${formatDateID(deleteTarget.date)} sebesar ${formatIDR(deleteTarget.revenue)} akan dihapus permanen dan mempengaruhi perhitungan rasio pengeluaran.`
            : ''
        }
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
        busy={deleting}
      />
    </div>
  );
}

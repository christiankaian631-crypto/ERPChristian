import { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Trash2, X } from 'lucide-react';
import type {
  DailyRevenue,
  ExpenseCategory,
  ExpenseEntry,
  PaymentMethod,
  PeriodFilter,
} from '../types/erp';
import { EXPENSE_CATEGORY_META } from '../types/erp';
import {
  downloadCSV,
  formatDateID,
  formatIDR,
  formatMonthYearID,
  formatPercent,
  getRatioAssessment,
  matchesRecordFilter,
} from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

interface ChemicalAtkViewProps {
  expenses: ExpenseEntry[];
  revenues: DailyRevenue[];
  outlets: string[];
  filter: PeriodFilter;
  onCreate: (payload: Omit<ExpenseEntry, 'id' | 'createdAt' | 'paymentMethod'>) => Promise<void>;
  onUpdate: (
    id: string,
    payload: Omit<ExpenseEntry, 'id' | 'createdAt' | 'paymentMethod'>
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const EMPTY_FORM: {
  outlet: string;
  date: string;
  category: ExpenseCategory;
  itemName: string;
  qty: string;
  unit: string;
  amount: string;
  refNumber: string;
  notes: string;
} = {
  outlet: '',
  date: '2026-12-01',
  category: 'ATK_OUTLET',
  itemName: '',
  qty: '1',
  unit: 'pcs',
  amount: '',
  refNumber: '',
  notes: '',
};

const CATEGORY_ORDER: ExpenseCategory[] = [
  'ATK_OUTLET',
  'ATK_YM',
  'CHEMICAL_OUTLET',
  'CHEMICAL_YM',
];

export function ChemicalAtkView({
  expenses,
  revenues,
  outlets,
  filter,
  onCreate,
  onUpdate,
  onDelete,
}: ChemicalAtkViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [recapGrouping, setRecapGrouping] = useState<'daily' | 'monthly'>('daily');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ExpenseCategory>('ALL');
  const [methodFilter, setMethodFilter] = useState<'ALL' | PaymentMethod>('ALL');
  const [deleteTarget, setDeleteTarget] = useState<ExpenseEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const periodRevenues = useMemo(() => {
    return revenues.filter((r) => matchesRecordFilter(r.date, r.outlet, filter));
  }, [revenues, filter]);

  const periodExpenses = useMemo(() => {
    const q = filter.search.trim().toLowerCase();
    return expenses
      .filter((e) => matchesRecordFilter(e.date, e.outlet, filter))
      .filter((e) => {
        if (!q) return true;
        return (
          e.itemName.toLowerCase().includes(q) ||
          e.outlet.toLowerCase().includes(q) ||
          e.refNumber.toLowerCase().includes(q) ||
          e.notes.toLowerCase().includes(q) ||
          EXPENSE_CATEGORY_META[e.category].label.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [expenses, filter]);

  const filteredListExpenses = useMemo(() => {
    return periodExpenses.filter((e) => {
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
      if (methodFilter !== 'ALL' && e.paymentMethod !== methodFilter) return false;
      return true;
    });
  }, [periodExpenses, categoryFilter, methodFilter]);

  const summary = useMemo(() => {
    const totalRevenue = periodRevenues.reduce((acc, r) => acc + r.revenue, 0);
    let atkOutlet = 0;
    let atkYm = 0;
    let chemOutlet = 0;
    let chemYm = 0;

    for (const e of periodExpenses) {
      if (e.category === 'ATK_OUTLET') atkOutlet += e.amount;
      if (e.category === 'ATK_YM') atkYm += e.amount;
      if (e.category === 'CHEMICAL_OUTLET') chemOutlet += e.amount;
      if (e.category === 'CHEMICAL_YM') chemYm += e.amount;
    }

    const totalPettyCash = atkOutlet + chemOutlet;
    const totalRo = atkYm + chemYm;
    const totalExpense = totalPettyCash + totalRo;
    const ratioPercent = totalRevenue > 0 ? (totalExpense / totalRevenue) * 100 : null;
    const atkRatio = totalRevenue > 0 ? ((atkOutlet + atkYm) / totalRevenue) * 100 : null;
    const chemRatio =
      totalRevenue > 0 ? ((chemOutlet + chemYm) / totalRevenue) * 100 : null;

    return {
      totalRevenue,
      atkOutlet,
      atkYm,
      chemOutlet,
      chemYm,
      totalPettyCash,
      totalRo,
      totalExpense,
      ratioPercent,
      atkRatio,
      chemRatio,
    };
  }, [periodRevenues, periodExpenses]);

  // Tabel Rekapan combining Revenue + 4 Chemical/ATK categories + Ratio Expense/Revenue
  const recapRows = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        revenue: number;
        atkOutlet: number;
        atkYm: number;
        chemOutlet: number;
        chemYm: number;
      }
    >();

    const ensureRow = (key: string) => {
      let row = map.get(key);
      if (!row) {
        row = { key, revenue: 0, atkOutlet: 0, atkYm: 0, chemOutlet: 0, chemYm: 0 };
        map.set(key, row);
      }
      return row;
    };

    for (const r of periodRevenues) {
      const key = recapGrouping === 'daily' ? r.date : r.date.slice(0, 7);
      const row = ensureRow(key);
      row.revenue += r.revenue;
    }

    for (const e of periodExpenses) {
      const key = recapGrouping === 'daily' ? e.date : e.date.slice(0, 7);
      const row = ensureRow(key);
      if (e.category === 'ATK_OUTLET') row.atkOutlet += e.amount;
      if (e.category === 'ATK_YM') row.atkYm += e.amount;
      if (e.category === 'CHEMICAL_OUTLET') row.chemOutlet += e.amount;
      if (e.category === 'CHEMICAL_YM') row.chemYm += e.amount;
    }

    return Array.from(map.values())
      .map((row) => {
        const totalPettyCash = row.atkOutlet + row.chemOutlet;
        const totalRo = row.atkYm + row.chemYm;
        const totalExpense = totalPettyCash + totalRo;
        const ratio = row.revenue > 0 ? (totalExpense / row.revenue) * 100 : null;
        return { ...row, totalPettyCash, totalRo, totalExpense, ratio };
      })
      .sort((a, b) => b.key.localeCompare(a.key));
  }, [periodRevenues, periodExpenses, recapGrouping]);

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

  const openEditForm = (item: ExpenseEntry) => {
    setEditingId(item.id);
    setForm({
      outlet: item.outlet,
      date: item.date,
      category: item.category,
      itemName: item.itemName,
      qty: String(item.qty),
      unit: item.unit,
      amount: String(item.amount),
      refNumber: item.refNumber,
      notes: item.notes,
    });
    setErrorMsg('');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(form.amount);
    const qtyNum = Number(form.qty || 1);

    if (!form.outlet.trim()) {
      setErrorMsg('Outlet wajib dipilih. Tambahkan outlet terlebih dahulu di Filter Bar atas.');
      return;
    }
    if (!form.date) {
      setErrorMsg('Tanggal wajib diisi.');
      return;
    }
    if (!form.itemName.trim()) {
      setErrorMsg('Nama item atau deskripsi belanja wajib diisi.');
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setErrorMsg('Nominal biaya harus lebih besar dari 0.');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const payload = {
        outlet: form.outlet,
        date: form.date,
        category: form.category,
        itemName: form.itemName.trim(),
        qty: Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 1,
        unit: form.unit.trim() || 'pcs',
        amount: amountNum,
        refNumber: form.refNumber.trim(),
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
      'Revenue (IDR)',
      'ATK Outlet - Petty Cash (IDR)',
      'ATK YM - RO (IDR)',
      'Chemical Outlet - Petty Cash (IDR)',
      'Chemical YM - RO (IDR)',
      'Total Petty Cash (IDR)',
      'Total RO (IDR)',
      'Total Expense (IDR)',
      'Ratio Expense / Revenue (%)',
    ];
    const rows = recapRows.map((row) => [
      recapGrouping === 'daily' ? row.key : formatMonthYearID(row.key),
      row.revenue,
      row.atkOutlet,
      row.atkYm,
      row.chemOutlet,
      row.chemYm,
      row.totalPettyCash,
      row.totalRo,
      row.totalExpense,
      row.ratio !== null ? row.ratio.toFixed(2) : 'N/A',
    ]);
    downloadCSV(`rekapan-chemical-atk-ratio-${recapGrouping}.csv`, headers, rows);
  };

  const overallAssessment = getRatioAssessment(summary.ratioPercent);
  const selectedMeta = EXPENSE_CATEGORY_META[form.category];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Chemical & ATK
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Kontrol pengeluaran ATK & Chemical (Petty Cash Outlet dan RO YM) beserta perbandingan rasio terhadap Revenue.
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
            className="px-4 py-2 inline-flex items-center gap-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Input Chemical & ATK
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 border-t-2 border-t-blue-600 rounded-lg p-4">
          <div className="text-xs font-medium text-blue-700">Total Expense Chemical & ATK</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatIDR(summary.totalExpense)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            ATK: {formatPercent(summary.atkRatio)} · Chem: {formatPercent(summary.chemRatio)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 border-t-2 border-t-teal-600 rounded-lg p-4">
          <div className="text-xs font-medium text-teal-700">Belanja Petty Cash (Outlet)</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatIDR(summary.totalPettyCash)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            ATK: {formatIDR(summary.atkOutlet)} · Chem: {formatIDR(summary.chemOutlet)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 border-t-2 border-t-indigo-600 rounded-lg p-4">
          <div className="text-xs font-medium text-indigo-700">Belanja RO (YM)</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatIDR(summary.totalRo)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            ATK: {formatIDR(summary.atkYm)} · Chem: {formatIDR(summary.chemYm)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 border-t-2 border-t-emerald-600 rounded-lg p-4">
          <div className="text-xs font-medium text-emerald-700">Ratio Expense / Revenue</div>
          <div className="mt-1.5 flex items-baseline gap-2.5">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {formatPercent(summary.ratioPercent)}
            </span>
            <span className={`text-xs font-semibold ${overallAssessment.toneClass}`}>
              {overallAssessment.label}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Basis Revenue: {formatIDR(summary.totalRevenue)}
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
              {editingId ? 'Edit Pengeluaran Chemical & ATK' : 'Input Pengeluaran Chemical & ATK Baru'}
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
                Kategori Pengeluaran
              </label>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm({ ...form, category: e.target.value as ExpenseCategory })
                }
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {CATEGORY_ORDER.map((cat) => (
                  <option key={cat} value={cat}>
                    {EXPENSE_CATEGORY_META[cat].label} ({EXPENSE_CATEGORY_META[cat].paymentMethod})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Metode Pembayaran (Otomatis)
              </label>
              <div className="h-9 px-3 flex items-center text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md truncate">
                {selectedMeta.paymentMethod} — {selectedMeta.methodDetail}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nominal Biaya (Rp)
              </label>
              <input
                type="number"
                required
                min={1}
                step={500}
                placeholder="250000"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nama Item / Deskripsi Belanja
              </label>
              <input
                type="text"
                required
                placeholder="Contoh: Kertas Thermal 80mm / Dishwashing Liquid 5L"
                value={form.itemName}
                onChange={(e) => setForm({ ...form, itemName: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Qty
                </label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={form.qty}
                  onChange={(e) => setForm({ ...form, qty: e.target.value })}
                  className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Satuan
                </label>
                <input
                  type="text"
                  placeholder="pcs / jerigen"
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                No. Referensi (Bon / RO)
              </label>
              <input
                type="text"
                placeholder={
                  selectedMeta.paymentMethod === 'Petty Cash'
                    ? 'PC-202612-002'
                    : 'RO-YM-2026-415'
                }
                value={form.refNumber}
                onChange={(e) => setForm({ ...form, refNumber: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Catatan Tambahan (Opsional)
            </label>
            <input
              type="text"
              placeholder="Keterangan pemakaian atau area outlet"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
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
              {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Pengeluaran'}
            </button>
          </div>
        </form>
      )}

      {/* Tabel Rekapan Chemical & ATK + Revenue & Ratio */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-slate-200 bg-blue-50/40">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Tabel Rekapan Chemical & ATK vs Revenue
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Menampilkan Revenue pada periode yang sama untuk menghitung Ratio Expense terhadap Revenue. Benchmark: Efisien ≤ 3.00% · Perhatian 3.01–5.00% · Tinggi &gt; 5.00%.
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
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Revenue</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">
                  ATK Outlet
                  <span className="block text-[11px] font-normal text-slate-400">Petty Cash</span>
                </th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">
                  ATK YM
                  <span className="block text-[11px] font-normal text-slate-400">RO</span>
                </th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">
                  Chem Outlet
                  <span className="block text-[11px] font-normal text-slate-400">Petty Cash</span>
                </th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">
                  Chem YM
                  <span className="block text-[11px] font-normal text-slate-400">RO</span>
                </th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Total Expense</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Ratio Exp / Rev</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {recapRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-sm text-slate-500">
                    Tidak ada data pada filter periode ini.{' '}
                    <button
                      type="button"
                      onClick={openCreateForm}
                      className="text-blue-700 font-medium hover:underline"
                    >
                      Input pengeluaran pertama
                    </button>
                  </td>
                </tr>
              ) : (
                recapRows.map((row) => {
                  const assessment = getRatioAssessment(row.ratio);
                  return (
                    <tr key={row.key} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {recapGrouping === 'daily'
                          ? formatDateID(row.key)
                          : formatMonthYearID(row.key)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        {row.revenue > 0 ? formatIDR(row.revenue) : 'Rp 0'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatIDR(row.atkOutlet)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatIDR(row.atkYm)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatIDR(row.chemOutlet)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatIDR(row.chemYm)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatIDR(row.totalExpense)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          {formatPercent(row.ratio)}
                        </span>
                        <span className={`ml-2 text-xs font-medium ${assessment.toneClass}`}>
                          {assessment.label}
                        </span>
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
                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatIDR(summary.totalRevenue)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatIDR(summary.atkOutlet)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatIDR(summary.atkYm)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatIDR(summary.chemOutlet)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatIDR(summary.chemYm)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatIDR(summary.totalExpense)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <span className="font-mono tabular-nums">
                      {formatPercent(summary.ratioPercent)}
                    </span>
                    <span className={`ml-2 text-xs font-medium ${overallAssessment.toneClass}`}>
                      {overallAssessment.label}
                    </span>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* List Data Input Chemical & ATK */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              List Data Input Chemical & ATK
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Rincian pembelanjaan per item beserta sumber dana (Petty Cash / RO).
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
              {CATEGORY_ORDER.map((cat) => (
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
                  {EXPENSE_CATEGORY_META[cat].label}
                </button>
              ))}
            </div>

            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as 'ALL' | PaymentMethod)}
              aria-label="Filter Metode Pembayaran"
              className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="ALL">Semua Metode</option>
              <option value="Petty Cash">Petty Cash (Outlet)</option>
              <option value="RO">RO (YM)</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Tanggal</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Outlet</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Kategori</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Metode</th>
                <th className="py-2.5 px-4">Item / Deskripsi</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Qty</th>
                <th className="py-2.5 px-4 whitespace-nowrap">No. Ref</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Nominal</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredListExpenses.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 px-4 text-center text-sm text-slate-500">
                    Tidak ada rincian pembelanjaan untuk filter yang dipilih.
                  </td>
                </tr>
              ) : (
                filteredListExpenses.map((item) => {
                  const meta = EXPENSE_CATEGORY_META[item.category];
                  return (
                    <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {formatDateID(item.date)}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                        {item.outlet}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {meta.label}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {item.paymentMethod === 'Petty Cash' ? 'Petty Cash (Outlet)' : 'RO (YM)'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800 max-w-xs">
                        <div className="truncate font-medium">{item.itemName}</div>
                        {item.notes && (
                          <div className="text-xs text-slate-500 truncate">{item.notes}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {item.qty} {item.unit}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {item.refNumber || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        {formatIDR(item.amount)}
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
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Data Pengeluaran?"
        description={
          deleteTarget
            ? `${deleteTarget.itemName} (${EXPENSE_CATEGORY_META[deleteTarget.category].label}) senilai ${formatIDR(deleteTarget.amount)} akan dihapus permanen.`
            : ''
        }
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
        busy={deleting}
      />
    </div>
  );
}

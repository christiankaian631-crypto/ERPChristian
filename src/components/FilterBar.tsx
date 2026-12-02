import { useState } from 'react';
import { Building2, Calendar, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import type { FilterMode, PeriodFilter } from '../types/erp';
import { MONTH_NAMES_ID } from '../types/erp';
import { describeFilterPeriod } from '../utils/formatters';

interface FilterBarProps {
  filter: PeriodFilter;
  outlets: string[];
  availableYears: number[];
  onChange: (next: PeriodFilter) => void;
  onAddOutlet: (name: string) => Promise<void>;
  onDeleteOutlet: (name: string) => Promise<void>;
  searchPlaceholder?: string;
  hideSearch?: boolean;
}

const MODE_OPTIONS: Array<{ id: FilterMode; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'date', label: 'Tanggal' },
  { id: 'month', label: 'Bulan' },
  { id: 'year', label: 'Tahun' },
];

export function FilterBar({
  filter,
  outlets,
  availableYears,
  onChange,
  onAddOutlet,
  onDeleteOutlet,
  searchPlaceholder = 'Cari catatan, item, atau isu...',
  hideSearch = false,
}: FilterBarProps) {
  const [managingOutlets, setManagingOutlets] = useState(false);
  const [newOutletName, setNewOutletName] = useState('');
  const [outletError, setOutletError] = useState('');
  const [savingOutlet, setSavingOutlet] = useState(false);
  const [deletingOutlet, setDeletingOutlet] = useState<string | null>(null);

  const handleReset = () => {
    onChange({
      outlet: filter.outlet,
      mode: 'all',
      date: '2026-12-01',
      month: 12,
      year: 2026,
      search: '',
    });
  };

  const handleSaveOutlet = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newOutletName.trim();
    if (!trimmed) return;
    setSavingOutlet(true);
    setOutletError('');
    try {
      await onAddOutlet(trimmed);
      onChange({ ...filter, outlet: trimmed });
      setNewOutletName('');
      setManagingOutlets(false);
    } catch (err) {
      setOutletError(err instanceof Error ? err.message : 'Gagal menambahkan outlet.');
    } finally {
      setSavingOutlet(false);
    }
  };

  const handleRemoveOutlet = async (name: string) => {
    setDeletingOutlet(name);
    setOutletError('');
    try {
      await onDeleteOutlet(name);
    } catch (err) {
      setOutletError(err instanceof Error ? err.message : 'Gagal menghapus outlet.');
    } finally {
      setDeletingOutlet(null);
    }
  };

  const isFiltered =
    filter.mode !== 'all' ||
    filter.search.trim().length > 0;

  return (
    <div className="no-print bg-white border border-slate-200 rounded-lg p-4 space-y-3">
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Pilihan Outlet (Terpisah Per Outlet) */}
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-blue-600 shrink-0" />
            <label htmlFor="global-outlet-select" className="text-xs font-medium text-slate-700 whitespace-nowrap">
              Outlet Aktif:
            </label>
            <select
              id="global-outlet-select"
              value={filter.outlet}
              onChange={(e) => onChange({ ...filter, outlet: e.target.value })}
              disabled={outlets.length === 0}
              className="h-9 px-3 text-xs font-medium bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 disabled:bg-slate-50 disabled:text-slate-400"
            >
              {outlets.length === 0 ? (
                <option value="">— Belum ada outlet —</option>
              ) : (
                outlets.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              onClick={() => {
                setManagingOutlets(!managingOutlets);
                setOutletError('');
              }}
              className="h-9 px-2.5 inline-flex items-center gap-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
              title="Tambah atau kelola daftar outlet"
            >
              <Plus className="h-3.5 w-3.5" />
              {outlets.length === 0 ? 'Tambah Outlet' : 'Kelola Outlet'}
            </button>
          </div>

          <span className="hidden sm:inline text-slate-300">|</span>

          {/* Filter Tanggal, Bulan & Tahun */}
          <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <Calendar className="h-4 w-4 text-blue-600" />
            <span>Periode:</span>
          </div>

          <div
            className="inline-flex items-center p-1 bg-slate-100 rounded-md"
            role="group"
            aria-label="Mode Filter Periode"
          >
            {MODE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange({ ...filter, mode: opt.id })}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  filter.mode === opt.id
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {filter.mode === 'date' && (
            <input
              type="date"
              value={filter.date}
              onChange={(e) => onChange({ ...filter, date: e.target.value })}
              aria-label="Pilih Tanggal"
              className="h-9 px-3 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          )}

          {filter.mode === 'month' && (
            <div className="flex items-center gap-2">
              <select
                value={filter.month}
                onChange={(e) =>
                  onChange({ ...filter, month: Number(e.target.value) })
                }
                aria-label="Pilih Bulan"
                className="h-9 px-3 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              >
                {MONTH_NAMES_ID.map((mName, idx) => (
                  <option key={mName} value={idx + 1}>
                    {mName}
                  </option>
                ))}
              </select>
              <select
                value={filter.year}
                onChange={(e) =>
                  onChange({ ...filter, year: Number(e.target.value) })
                }
                aria-label="Pilih Tahun"
                className="h-9 px-3 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          )}

          {filter.mode === 'year' && (
            <select
              value={filter.year}
              onChange={(e) =>
                onChange({ ...filter, year: Number(e.target.value) })
              }
              aria-label="Pilih Tahun"
              className="h-9 px-3 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!hideSearch && (
            <div className="relative flex-1 sm:w-60">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={filter.search}
                onChange={(e) => onChange({ ...filter, search: e.target.value })}
                placeholder={searchPlaceholder}
                className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>
          )}
          {isFiltered && (
            <button
              type="button"
              onClick={handleReset}
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Inline Manage / Add / Delete Outlets */}
      {(managingOutlets || outlets.length === 0) && (
        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          {outlets.length === 0 && !managingOutlets && (
            <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
              Belum ada outlet terdaftar. Silakan tambahkan nama outlet Anda di bawah ini sebelum mulai menginput laporan.
            </div>
          )}

          <form
            onSubmit={handleSaveOutlet}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              required
              placeholder="Masukkan nama outlet baru..."
              value={newOutletName}
              onChange={(e) => setNewOutletName(e.target.value)}
              className="h-8 px-3 w-72 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="submit"
              disabled={savingOutlet}
              className="h-8 px-3 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-60"
            >
              {savingOutlet ? 'Menyimpan...' : 'Simpan Outlet'}
            </button>
            {managingOutlets && outlets.length > 0 && (
              <button
                type="button"
                onClick={() => setManagingOutlets(false)}
                className="h-8 px-2 text-xs text-slate-500 hover:text-slate-800"
                aria-label="Tutup kelola outlet"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            {outletError && <span className="text-xs text-red-600">{outletError}</span>}
          </form>

          {outlets.length > 0 && managingOutlets && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500">Daftar outlet:</span>
              {outlets.map((o) => (
                <div
                  key={o}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md"
                >
                  <span>{o}</span>
                  <button
                    type="button"
                    disabled={deletingOutlet === o}
                    onClick={() => handleRemoveOutlet(o)}
                    className="text-slate-400 hover:text-red-600 transition-colors disabled:opacity-50"
                    title={`Hapus ${o}`}
                    aria-label={`Hapus outlet ${o}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="text-xs text-slate-500">
        Filter aktif: <strong className="font-medium text-slate-800">{describeFilterPeriod(filter)}</strong>
      </div>
    </div>
  );
}

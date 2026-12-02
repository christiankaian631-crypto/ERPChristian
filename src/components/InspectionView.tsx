import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Download,
  Eye,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  InspectionItem,
  InspectionPriority,
  InspectionStatus,
  PeriodFilter,
} from '../types/erp';
import {
  INSPECTION_PRIORITIES,
  INSPECTION_PRIORITY_META,
  INSPECTION_STATUSES,
} from '../types/erp';
import {
  calculateInspectionDueDate,
  compressImageToDataUrl,
  downloadCSV,
  formatDateID,
  getInspectionDeadlineInfo,
  getTodayIsoDate,
  matchesRecordFilter,
} from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

interface InspectionViewProps {
  inspections: InspectionItem[];
  outlets: string[];
  filter: PeriodFilter;
  onCreate: (payload: Omit<InspectionItem, 'id' | 'createdAt'>) => Promise<void>;
  onUpdate: (
    id: string,
    payload: Partial<Omit<InspectionItem, 'id' | 'createdAt'>>
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onOpenOverduePopup: () => void;
}

const EMPTY_FORM: {
  outlet: string;
  inputDate: string;
  findingItem: string;
  description: string;
  priority: InspectionPriority;
  status: InspectionStatus;
  pic: string;
  photoDataUrl: string;
  photoName: string;
} = {
  outlet: '',
  inputDate: getTodayIsoDate(),
  findingItem: '',
  description: '',
  priority: 'URGENT',
  status: 'Open',
  pic: '',
  photoDataUrl: '',
  photoName: '',
};

function getStatusColorClass(status: InspectionStatus): string {
  if (status === 'Complete') return 'text-emerald-700';
  if (status === 'In Progress') return 'text-amber-700';
  return 'text-red-700';
}

export function InspectionView({
  inspections,
  outlets,
  filter,
  onCreate,
  onUpdate,
  onDelete,
  onOpenOverduePopup,
}: InspectionViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | InspectionPriority>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | InspectionStatus>('ALL');
  const [lightboxItem, setLightboxItem] = useState<InspectionItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InspectionItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const periodInspections = useMemo(() => {
    const q = filter.search.trim().toLowerCase();
    return inspections
      .filter((item) => matchesRecordFilter(item.inputDate, item.outlet, filter))
      .filter((item) => {
        if (!q) return true;
        return (
          item.outlet.toLowerCase().includes(q) ||
          item.findingItem.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.pic.toLowerCase().includes(q) ||
          INSPECTION_PRIORITY_META[item.priority].label.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.inputDate.localeCompare(a.inputDate));
  }, [inspections, filter]);

  const filteredList = useMemo(() => {
    return periodInspections.filter((item) => {
      if (priorityFilter !== 'ALL' && item.priority !== priorityFilter) return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      return true;
    });
  }, [periodInspections, priorityFilter, statusFilter]);

  const overdueInPeriod = useMemo(() => {
    return periodInspections.filter((item) => getInspectionDeadlineInfo(item).isOverdue);
  }, [periodInspections]);

  const recapByPriority = useMemo(() => {
    return INSPECTION_PRIORITIES.map((priority) => {
      const items = periodInspections.filter((i) => i.priority === priority);
      const open = items.filter((i) => i.status === 'Open').length;
      const inProgress = items.filter((i) => i.status === 'In Progress').length;
      const complete = items.filter((i) => i.status === 'Complete').length;
      const overdue = items.filter((i) => getInspectionDeadlineInfo(i).isOverdue).length;
      return {
        priority,
        meta: INSPECTION_PRIORITY_META[priority],
        total: items.length,
        open,
        inProgress,
        complete,
        overdue,
      };
    });
  }, [periodInspections]);

  const openCreateForm = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      outlet: filter.outlet !== 'ALL' ? filter.outlet : outlets[0] ?? '',
      inputDate: filter.mode === 'date' ? filter.date : getTodayIsoDate(),
    });
    setErrorMsg('');
    setFormOpen(true);
  };

  const openEditForm = (item: InspectionItem) => {
    setEditingId(item.id);
    setForm({
      outlet: item.outlet,
      inputDate: item.inputDate,
      findingItem: item.findingItem,
      description: item.description,
      priority: item.priority,
      status: item.status,
      pic: item.pic,
      photoDataUrl: item.photoDataUrl,
      photoName: item.photoName,
    });
    setErrorMsg('');
    setFormOpen(true);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Harap pilih file gambar (JPG, PNG, WebP).');
      return;
    }
    const targetOutlet = form.outlet || filter.outlet || outlets[0] || '';
    if (!targetOutlet) {
      setErrorMsg('Outlet wajib dipilih sebelum mengunggah foto.');
      return;
    }
    setUploadingPhoto(true);
    setErrorMsg('');
    try {
      const dataUrl = await compressImageToDataUrl(file, 900, 0.78);
      const res = await fetch('/api/uploads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          outlet: targetOutlet,
          fileName: file.name,
          dataUrl,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Gagal mengunggah file foto.');
      }
      const uploaded = (await res.json()) as { url: string; name: string };
      setForm((prev) => ({
        ...prev,
        photoDataUrl: uploaded.url,
        photoName: uploaded.name || file.name,
      }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses foto.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.outlet.trim()) {
      setErrorMsg('Outlet wajib dipilih. Tambahkan outlet terlebih dahulu di Filter Bar atas.');
      return;
    }
    if (!form.inputDate || !form.findingItem.trim() || !form.description.trim()) {
      setErrorMsg('Tanggal Input, Item Temuan, dan Keterangan wajib diisi.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const payload = {
        outlet: form.outlet,
        inputDate: form.inputDate,
        findingItem: form.findingItem.trim(),
        description: form.description.trim(),
        priority: form.priority,
        status: form.status,
        pic: form.pic.trim() || 'Tim Inspeksi Outlet',
        photoDataUrl: form.photoDataUrl,
        photoName: form.photoName,
      };
      if (editingId) {
        await onUpdate(editingId, payload);
      } else {
        await onCreate(payload);
      }
      setFormOpen(false);
      setEditingId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan data inspeksi.');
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
      'Tanggal Input',
      'Prioritas',
      'Batas SLA',
      'Jatuh Tempo',
      'Status Waktu',
      'Item Temuan',
      'Keterangan',
      'PIC',
      'Status',
      'Lampiran Foto',
    ];
    const rows = filteredList.map((item) => {
      const meta = INSPECTION_PRIORITY_META[item.priority];
      const info = getInspectionDeadlineInfo(item);
      return [
        item.inputDate,
        meta.label,
        meta.slaLabel,
        info.dueDate,
        info.statusLabel,
        item.findingItem,
        item.description,
        item.pic,
        item.status,
        item.photoDataUrl ? item.photoName || 'Ada Foto' : 'Tidak Ada',
      ];
    });
    downloadCSV('rekapan-inspeksi-outlet.csv', headers, rows);
  };

  const previewDueDate = calculateInspectionDueDate(form.inputDate, form.priority);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Inspeksi & Temuan Outlet
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Monitoring temuan lapangan dengan batas waktu Urgent (3 Hari), Critical (1 Minggu), dan No Urgent (1 Bulan) beserta bukti foto.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {overdueInPeriod.length > 0 && (
            <button
              type="button"
              onClick={onOpenOverduePopup}
              className="px-3.5 py-2 inline-flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 transition-colors whitespace-nowrap shrink-0"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Lihat Peringatan ({overdueInPeriod.length} Lewat Waktu)
            </button>
          )}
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
            className="px-4 py-2 inline-flex items-center gap-2 text-xs font-medium text-white bg-violet-700 rounded-md hover:bg-violet-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Input Temuan Inspeksi
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 border-t-2 border-t-violet-600 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Total Temuan Inspeksi</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {periodInspections.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Complete: {periodInspections.filter((i) => i.status === 'Complete').length} · Aktif:{' '}
            {periodInspections.filter((i) => i.status !== 'Complete').length}
          </div>
        </div>

        <div className="bg-white border border-slate-200 border-t-2 border-t-red-600 rounded-lg p-4">
          <div className="text-xs font-medium text-red-700">Urgent (Batas 3 Hari)</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {recapByPriority[0].total}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Complete: {recapByPriority[0].complete} · Terlambat: {recapByPriority[0].overdue}
          </div>
        </div>

        <div className="bg-white border border-slate-200 border-t-2 border-t-amber-500 rounded-lg p-4">
          <div className="text-xs font-medium text-amber-700">Critical (Batas 1 Minggu)</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {recapByPriority[1].total}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Complete: {recapByPriority[1].complete} · Terlambat: {recapByPriority[1].overdue}
          </div>
        </div>

        <div className="bg-white border border-slate-200 border-t-2 border-t-blue-600 rounded-lg p-4">
          <div className="text-xs font-medium text-blue-700">No Urgent (Batas 1 Bulan)</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {recapByPriority[2].total}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Complete: {recapByPriority[2].complete} · Terlambat: {recapByPriority[2].overdue}
          </div>
        </div>
      </div>

      {/* Inline Input / Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-violet-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingId ? 'Edit Temuan Inspeksi' : 'Input Temuan Inspeksi Baru'}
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
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-violet-600"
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
                Tanggal Input
              </label>
              <input
                type="date"
                required
                value={form.inputDate}
                onChange={(e) => setForm({ ...form, inputDate: e.target.value })}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Prioritas & Batas Waktu
              </label>
              <select
                value={form.priority}
                onChange={(e) =>
                  setForm({ ...form, priority: e.target.value as InspectionPriority })
                }
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-violet-600"
              >
                <option value="URGENT">Urgent (3 Hari)</option>
                <option value="CRITICAL">Critical (1 Minggu)</option>
                <option value="NO_URGENT">No Urgent (1 Bulan)</option>
              </select>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500">
                Jatuh tempo: {formatDateID(previewDueDate)}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Status
              </label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as InspectionStatus })
                }
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-violet-600"
              >
                {INSPECTION_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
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
                placeholder="Contoh: Teknisi / MOD"
                value={form.pic}
                onChange={(e) => setForm({ ...form, pic: e.target.value })}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Item Temuan
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Seal Pintu Chiller Bar Mengendur"
                  value={form.findingItem}
                  onChange={(e) => setForm({ ...form, findingItem: e.target.value })}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Keterangan
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Detail kondisi temuan, lokasi area, serta tindakan yang diperlukan..."
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full p-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
              </div>
            </div>

            {/* Upload Photo Section */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Upload Foto Temuan
              </label>
              <div className="border border-dashed border-slate-300 rounded-lg p-4 bg-slate-50/70">
                {form.photoDataUrl ? (
                  <div className="flex items-start gap-4">
                    <img
                      src={form.photoDataUrl}
                      alt="Preview temuan inspeksi"
                      className="w-28 h-28 object-cover rounded-md border border-slate-200 bg-white shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="text-xs font-medium text-slate-800 truncate">
                        {form.photoName || 'Foto terlampir'}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="cursor-pointer px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50">
                          <Upload className="h-3.5 w-3.5" />
                          Ganti Foto
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handlePhotoChange}
                            className="sr-only"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setForm({ ...form, photoDataUrl: '', photoName: '' })
                          }
                          className="px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50"
                        >
                          Hapus Foto
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <label className="cursor-pointer flex flex-col items-center justify-center py-4 text-center">
                    <div className="p-2.5 bg-violet-50 text-violet-700 rounded-lg mb-2">
                      <Camera className="h-5 w-5" />
                    </div>
                    <span className="text-xs font-medium text-slate-800">
                      {uploadingPhoto ? 'Memproses foto...' : 'Klik untuk Upload Foto Bukti Temuan'}
                    </span>
                    <span className="text-[11px] text-slate-500 mt-0.5">
                      Format JPG, PNG, atau WebP (otomatis dikompresi)
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoChange}
                      className="sr-only"
                    />
                  </label>
                )}
              </div>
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
              disabled={saving || uploadingPhoto}
              className="px-4 py-2 text-xs font-medium text-white bg-violet-700 rounded-md hover:bg-violet-800 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Temuan'}
            </button>
          </div>
        </form>
      )}

      {/* Tabel Rekapan Inspeksi */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-violet-50/40">
          <h3 className="text-sm font-semibold text-slate-900">
            Tabel Rekapan Laporan Inspeksi per Prioritas
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Rekap jumlah temuan berdasarkan batas SLA Urgent (3 Hari), Critical (1 Minggu), dan No Urgent (1 Bulan).
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4">Prioritas & Batas Waktu</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Open</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">In Progress</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Complete</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Lewat Waktu</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Total Temuan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {recapByPriority.map((row) => (
                <tr key={row.priority} className="hover:bg-slate-50 transition-colors">
                  <td className="py-2.5 px-4 font-medium text-slate-900">
                    <span className={row.meta.toneClass}>{row.meta.label}</span>
                    <span className="ml-2 text-xs text-slate-500">({row.meta.slaLabel})</span>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                    {row.open}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700">
                    {row.inProgress}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 font-medium">
                    {row.complete}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-700 font-semibold">
                    {row.overdue}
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
                <td className="py-3 px-4 text-right font-mono tabular-nums">
                  {periodInspections.filter((i) => i.status === 'Open').length}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700">
                  {periodInspections.filter((i) => i.status === 'In Progress').length}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                  {periodInspections.filter((i) => i.status === 'Complete').length}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">
                  {overdueInPeriod.length}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums">
                  {periodInspections.length}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* List Data Input Inspeksi */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              List Data Temuan Inspeksi
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Menampilkan tanggal input, batas waktu SLA, status penyelesaian, dan foto bukti lapangan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setPriorityFilter('ALL')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  priorityFilter === 'ALL'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua
              </button>
              {INSPECTION_PRIORITIES.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPriorityFilter(p)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    priorityFilter === p
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {INSPECTION_PRIORITY_META[p].label} ({INSPECTION_PRIORITY_META[p].slaLabel})
                </button>
              ))}
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | InspectionStatus)}
              aria-label="Filter Status Inspeksi"
              className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-600"
            >
              <option value="ALL">Semua Status</option>
              {INSPECTION_STATUSES.map((st) => (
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
                <th className="py-2.5 px-4 whitespace-nowrap">Tanggal Input</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Outlet</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Prioritas & Batas</th>
                <th className="py-2.5 px-4">Item Temuan & Keterangan</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Foto</th>
                <th className="py-2.5 px-4 whitespace-nowrap">PIC</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredList.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-sm text-slate-500">
                    Tidak ada temuan inspeksi untuk filter yang dipilih.{' '}
                    <button
                      type="button"
                      onClick={openCreateForm}
                      className="text-violet-700 font-medium hover:underline"
                    >
                      Input temuan pertama
                    </button>
                  </td>
                </tr>
              ) : (
                filteredList.map((item) => {
                  const meta = INSPECTION_PRIORITY_META[item.priority];
                  const deadline = getInspectionDeadlineInfo(item);
                  return (
                    <tr
                      key={item.id}
                      className={
                        deadline.isOverdue
                          ? 'bg-red-50/40 hover:bg-red-50/70 transition-colors'
                          : 'hover:bg-slate-50 transition-colors'
                      }
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        <div>{formatDateID(item.inputDate)}</div>
                        <div className="text-[11px] text-slate-400">
                          JT: {formatDateID(deadline.dueDate)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                        {item.outlet}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className={`text-xs font-semibold ${meta.toneClass}`}>
                          {meta.label} · {meta.slaLabel}
                        </div>
                        <div className={`text-xs font-mono tabular-nums mt-0.5 ${deadline.toneClass}`}>
                          {deadline.statusLabel}
                        </div>
                      </td>
                      <td className="py-3 px-4 max-w-md">
                        <div className="font-medium text-slate-900">{item.findingItem}</div>
                        <div className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                          {item.description}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {item.photoDataUrl ? (
                          <button
                            type="button"
                            onClick={() => setLightboxItem(item)}
                            className="group relative inline-flex items-center gap-1.5 text-xs text-violet-700 hover:text-violet-900"
                            title="Lihat foto temuan"
                          >
                            <img
                              src={item.photoDataUrl}
                              alt={item.findingItem}
                              className="w-10 h-10 object-cover rounded border border-slate-200 group-hover:opacity-90"
                            />
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Tanpa foto</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {item.pic}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <select
                          value={item.status}
                          onChange={(e) =>
                            onUpdate(item.id, {
                              status: e.target.value as InspectionStatus,
                            })
                          }
                          aria-label={`Ubah status ${item.findingItem}`}
                          className={`h-8 px-2 text-xs font-medium bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-violet-600 ${getStatusColorClass(
                            item.status
                          )}`}
                        >
                          {INSPECTION_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditForm(item)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
                            title="Edit temuan"
                            aria-label="Edit temuan"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                            title="Hapus temuan"
                            aria-label="Hapus temuan"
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

      {/* Photo Lightbox */}
      {lightboxItem && lightboxItem.photoDataUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4"
          onClick={() => setLightboxItem(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="max-w-3xl w-full bg-white rounded-lg overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h4 className="text-sm font-semibold text-slate-900 truncate">
                  {lightboxItem.findingItem}
                </h4>
                <div className="text-xs text-slate-500 font-mono tabular-nums">
                  Tanggal Input: {formatDateID(lightboxItem.inputDate)} · {lightboxItem.pic}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded"
                aria-label="Tutup pratinjau foto"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-slate-950 flex items-center justify-center p-4 max-h-[75vh]">
              <img
                src={lightboxItem.photoDataUrl}
                alt={lightboxItem.findingItem}
                className="max-h-[68vh] w-auto object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Temuan Inspeksi?"
        description={
          deleteTarget
            ? `Temuan "${deleteTarget.findingItem}" tanggal input ${formatDateID(deleteTarget.inputDate)} akan dihapus permanen.`
            : ''
        }
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
        busy={deleting}
      />
    </div>
  );
}

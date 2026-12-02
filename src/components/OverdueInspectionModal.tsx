import { AlertTriangle, CheckCircle2, Clock, X } from 'lucide-react';
import type { InspectionItem } from '../types/erp';
import { INSPECTION_PRIORITY_META } from '../types/erp';
import { formatDateID, getInspectionDeadlineInfo } from '../utils/formatters';

interface OverdueInspectionModalProps {
  open: boolean;
  overdueItems: InspectionItem[];
  onClose: () => void;
  onMarkComplete: (id: string) => Promise<void>;
  onGoToInspections: () => void;
}

export function OverdueInspectionModal({
  open,
  overdueItems,
  onClose,
  onMarkComplete,
  onGoToInspections,
}: OverdueInspectionModalProps) {
  if (!open || overdueItems.length === 0) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="overdue-modal-title"
    >
      <div className="w-full max-w-2xl bg-white border border-red-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Alert Header */}
        <div className="bg-red-600 text-white px-6 py-4 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-red-700 rounded-lg shrink-0">
              <AlertTriangle className="h-5 w-5 text-white" />
            </div>
            <div>
              <h3 id="overdue-modal-title" className="text-base font-semibold">
                Peringatan Inspeksi Melewati Batas Waktu
              </h3>
              <p className="text-xs text-red-100 mt-0.5">
                Terdapat {overdueItems.length} temuan inspeksi yang belum berstatus Complete dan telah melewati batas SLA.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-red-100 hover:text-white hover:bg-red-700 rounded-md transition-colors"
            aria-label="Tutup peringatan"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Overdue List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200 p-6 space-y-4">
          {overdueItems.map((item, index) => {
            const meta = INSPECTION_PRIORITY_META[item.priority];
            const info = getInspectionDeadlineInfo(item);
            return (
              <div
                key={item.id}
                className={index > 0 ? 'pt-4 flex flex-col sm:flex-row gap-4 justify-between' : 'flex flex-col sm:flex-row gap-4 justify-between'}
              >
                <div className="flex gap-3 min-w-0">
                  {item.photoDataUrl ? (
                    <img
                      src={item.photoDataUrl}
                      alt={item.findingItem}
                      className="w-16 h-16 rounded-md object-cover border border-slate-200 shrink-0"
                    />
                  ) : null}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-800">{item.outlet}</span>
                      <span className="text-slate-300">·</span>
                      <span className={`font-semibold ${meta.toneClass}`}>
                        {meta.label} ({meta.slaLabel})
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        Input: {formatDateID(item.inputDate)}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono tabular-nums text-red-700 font-semibold inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        Jatuh Tempo {formatDateID(info.dueDate)} ({info.statusLabel})
                      </span>
                    </div>
                    <h4 className="mt-1 text-sm font-semibold text-slate-900">
                      {item.findingItem}
                    </h4>
                    <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">
                      {item.description}
                    </p>
                    <div className="mt-1 text-xs text-slate-500">
                      PIC: <strong className="font-medium text-slate-700">{item.pic}</strong> · Status:{' '}
                      <strong className="font-medium text-slate-700">{item.status}</strong>
                    </div>
                  </div>
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onMarkComplete(item.id)}
                    className="px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition-colors whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Tandai Complete
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onGoToInspections();
            }}
            className="px-4 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors whitespace-nowrap"
          >
            Kelola di Menu Inspeksi
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
          >
            Tutup Peringatan
          </button>
        </div>
      </div>
    </div>
  );
}

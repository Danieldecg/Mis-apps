import { RotateCcw, Trash2, X } from 'lucide-react';
import { TrashRecord } from '../types';
import { formatBytes, formatDateTimeEs } from '../lib/format';

interface TrashDrawerProps {
  items: TrashRecord[];
  onClose: () => void;
  onRestoreOne: (imageId: string) => void;
  onRestoreAll: () => void;
}

export function TrashDrawer({
  items,
  onClose,
  onRestoreOne,
  onRestoreAll,
}: TrashDrawerProps) {
  const totalBytes = items.reduce((acc, i) => acc + i.size, 0);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-md h-full bg-white dark:bg-[#131B24] border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Papelera recuperable
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {items.length} elementos · {formatBytes(totalBytes)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar papelera"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {items.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <Trash2 className="w-6 h-6 mx-auto text-slate-400" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                La papelera está vacía
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                La aplicación nunca vacía la papelera automáticamente ni realiza eliminaciones definitivas silenciosas.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {item.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                    {item.folder} · {formatBytes(item.size)} · {item.simulated ? 'Simulada' : 'Papelera local'}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Movida el {formatDateTimeEs(item.trashedAt)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onRestoreOne(item.imageId)}
                  className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restaurar
                </button>
              </div>
            ))
          )}
        </div>

        {items.length > 0 && (
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <button
              type="button"
              onClick={onRestoreAll}
              className="w-full min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Restaurar todos los elementos
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

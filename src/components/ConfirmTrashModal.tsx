import { AlertTriangle, ShieldCheck, Trash2, X } from 'lucide-react';
import { ImageRecord } from '../types';
import { formatBytes, isMessagingFolder } from '../lib/format';

interface ConfirmTrashModalProps {
  selectedRecords: ImageRecord[];
  protectedExcludedCount: number;
  simulationMode: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmTrashModal({
  selectedRecords,
  protectedExcludedCount,
  simulationMode,
  onCancel,
  onConfirm,
}: ConfirmTrashModalProps) {
  const totalBytes = selectedRecords.reduce((acc, r) => acc + r.size, 0);
  const foldersAffected = Array.from(new Set(selectedRecords.map((r) => r.folder)));
  const duplicateCount = selectedRecords.filter((r) => Boolean(r.duplicateGroupId)).length;
  const messagingCount = selectedRecords.filter((r) => isMessagingFolder(r.folder)).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] shadow-2xl">
        <div className="sticky top-0 bg-white dark:bg-[#131B24] border-b border-slate-200 dark:border-slate-800 px-6 py-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {simulationMode ? 'Confirmar simulación de papelera' : 'Confirmar envío a la papelera'}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cerrar confirmación"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Summary metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-900 p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Imágenes</p>
              <p className="text-lg font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {selectedRecords.length}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-900 p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Recuperable</p>
              <p className="text-lg font-mono tabular-nums font-semibold text-teal-800 dark:text-teal-300">
                {formatBytes(totalBytes)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-900 p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Duplicados</p>
              <p className="text-lg font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {duplicateCount}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-900 p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Protegidas excluidas</p>
              <p className="text-lg font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-300">
                {protectedExcludedCount}
              </p>
            </div>
          </div>

          {/* Affected folders */}
          <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              Carpetas afectadas ({foldersAffected.length}):{' '}
            </span>
            {foldersAffected.join(', ')}
          </div>

          {/* Thumbnail preview strip */}
          <div>
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Vista previa de la selección
            </p>
            <div className="grid grid-cols-5 sm:grid-cols-6 gap-2">
              {selectedRecords.slice(0, 12).map((r) => (
                <div
                  key={r.id}
                  className="aspect-square rounded-lg overflow-hidden bg-slate-200 dark:bg-slate-800"
                >
                  {r.objectUrl ? (
                    <img
                      src={r.objectUrl}
                      alt={r.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[10px] text-slate-500 p-1 text-center truncate">
                      {r.name}
                    </div>
                  )}
                </div>
              ))}
            </div>
            {selectedRecords.length > 12 && (
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Y {selectedRecords.length - 12} imágenes más en esta selección.
              </p>
            )}
          </div>

          {/* Honest warnings (§11.4) */}
          <div className="space-y-2.5 rounded-2xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>
                {simulationMode
                  ? 'Modo simulación activo: las imágenes se moverán únicamente a la papelera interna de prueba dentro de esta app. Ningún archivo real será modificado ni borrado.'
                  : 'En navegadores web no existe acceso directo a la papelera del sistema Android (MediaStore.createTrashRequest). Los elementos pasarán a la papelera recuperable de la app para que puedas revisarlos o restaurarlos antes de borrarlos definitivamente desde tu gestor de archivos.'}
              </p>
            </div>
            {messagingCount > 0 && (
              <p>
                Incluye <strong>{messagingCount}</strong> imágenes de aplicaciones de mensajería; eliminarlas del teléfono podría afectar su disponibilidad dentro de los chats.
              </p>
            )}
            <p>
              Antes de confirmar se valida nuevamente que no se elimine ninguna fotografía protegida ni todas las copias de un duplicado exacto. El espacio real no se libera hasta vaciar la papelera del dispositivo y revisar copias en la nube.
            </p>
          </div>
        </div>

        <div className="sticky bottom-0 bg-white dark:bg-[#131B24] border-t border-slate-200 dark:border-slate-800 px-6 py-4 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Revisar selección
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="min-h-[44px] px-5 rounded-xl bg-rose-700 hover:bg-rose-800 dark:bg-rose-600 dark:hover:bg-rose-500 text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
          >
            {simulationMode ? (
              <ShieldCheck className="w-4 h-4" />
            ) : (
              <Trash2 className="w-4 h-4" />
            )}
            <span>
              {simulationMode ? 'Simular envío a la papelera' : 'Enviar a la papelera'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

import { useMemo, useState } from 'react';
import {
  Clock,
  FolderLock,
  Heart,
  Image as ImageIcon,
  Lock,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Star,
  UserCheck,
} from 'lucide-react';
import { ImageRecord } from '../types';
import { PROTECTION_REASON_LABELS } from '../constants';
import { formatBytes, formatDateEs } from '../lib/format';

type ProtectedFilter =
  | 'all'
  | 'manual'
  | 'auto'
  | 'folder'
  | 'temporal'
  | 'content'
  | 'favorite';

interface ProtectedViewProps {
  records: ImageRecord[];
  onOpenViewer: (record: ImageRecord) => void;
  onRemoveManualProtection: (id: string) => void;
  onToggleFavorite: (id: string) => void;
}

const FILTER_OPTIONS: Array<{ id: ProtectedFilter; label: string; icon: typeof ShieldCheck }> = [
  { id: 'all', label: 'Todas', icon: ShieldCheck },
  { id: 'manual', label: 'Manual', icon: UserCheck },
  { id: 'auto', label: 'Automática', icon: Sparkles },
  { id: 'folder', label: 'Carpeta', icon: FolderLock },
  { id: 'temporal', label: 'Antigüedad', icon: Clock },
  { id: 'content', label: 'Contenido', icon: ImageIcon },
  { id: 'favorite', label: 'Favoritas', icon: Heart },
];

export function ProtectedView({
  records,
  onOpenViewer,
  onRemoveManualProtection,
  onToggleFavorite,
}: ProtectedViewProps) {
  const [filter, setFilter] = useState<ProtectedFilter>('all');
  const [pendingUnlock, setPendingUnlock] = useState<ImageRecord | null>(null);

  const protectedRecords = useMemo(() => {
    return records.filter((r) => !r.inTrash && r.isProtected);
  }, [records]);

  const filtered = useMemo(() => {
    return protectedRecords.filter((r) => {
      if (filter === 'all') return true;
      if (filter === 'manual') return r.manualProtected;
      if (filter === 'favorite') return r.isFavorite;
      if (filter === 'folder') {
        return r.protectionReasons.some((x) => x === 'folder_reinforced' || x === 'folder_excluded');
      }
      if (filter === 'temporal') return r.protectionReasons.includes('temporal');
      if (filter === 'content') {
        return r.protectionReasons.some(
          (x) =>
            x === 'content_person' ||
            x === 'content_pet' ||
            x === 'content_nature' ||
            x === 'content_embedded_photo' ||
            x === 'content_important_doc' ||
            x === 'content_camera'
        );
      }
      // auto: cualquiera no exclusivamente manual/favorita
      return r.protectionReasons.some((x) => x !== 'manual' && x !== 'favorite');
    });
  }, [protectedRecords, filter]);

  const totalActiveCount = Math.max(1, records.filter((r) => !r.inTrash).length);
  const protectedPct = Math.round((protectedRecords.length / totalActiveCount) * 100);
  const totalProtectedBytes = protectedRecords.reduce((acc, r) => acc + r.size, 0);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-teal-200/80 dark:border-teal-800/80 bg-white dark:bg-[#131B24] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="w-11 h-11 rounded-2xl bg-teal-100 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 inline-flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Fotografías protegidas
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 tabular-nums">
              {protectedRecords.length} excluidas del borrado masivo · {formatBytes(totalProtectedBytes)} a salvo
            </p>
          </div>
        </div>

        <div className="w-full sm:w-48 space-y-1.5">
          <div className="flex justify-between text-xs font-mono tabular-nums text-teal-800 dark:text-teal-300">
            <span>Cobertura</span>
            <span>{records.length > 0 ? `${protectedPct}%` : '0%'}</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-teal-600 dark:bg-teal-400 transition-all duration-300"
              style={{ width: `${records.length > 0 ? protectedPct : 0}%` }}
            />
          </div>
        </div>
      </div>

      {/* Interactive Filter Segmented Bar with Icons */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 overflow-x-auto">
        {FILTER_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = filter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`min-h-[38px] px-3 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-10 text-center">
          <Lock className="w-6 h-6 mx-auto text-teal-700 dark:text-teal-400" />
          <p className="mt-2.5 text-sm font-medium text-slate-800 dark:text-slate-200">
            No hay imágenes protegidas en esta categoría
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Las protecciones manuales persisten entre sesiones y nuevos análisis.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filtered.map((item) => {
            const reasonsText = item.protectionReasons
              .map((r) => PROTECTION_REASON_LABELS[r])
              .join(' · ');

            return (
              <article
                key={item.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-3.5 flex gap-3.5 items-start"
              >
                <button
                  type="button"
                  onClick={() => onOpenViewer(item)}
                  className="w-20 h-20 rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                >
                  {item.objectUrl ? (
                    <img
                      src={item.objectUrl}
                      alt={item.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-400">
                      <Lock className="w-5 h-5" />
                    </div>
                  )}
                </button>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenViewer(item)}
                      className="text-left text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-teal-700 dark:hover:text-teal-300 truncate cursor-pointer"
                    >
                      {item.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(item.id)}
                      aria-label={item.isFavorite ? 'Quitar de favoritas' : 'Marcar como favorita'}
                      className="min-h-[34px] min-w-[34px] -mt-1 -mr-1 inline-flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                    >
                      {item.isFavorite ? (
                        <Heart className="w-4 h-4 text-rose-600 dark:text-rose-400 fill-current" />
                      ) : (
                        <Star className="w-4 h-4 text-slate-400" />
                      )}
                    </button>
                  </div>

                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                    {item.folder} · {formatBytes(item.size)} · {formatDateEs(item.createdAt || item.lastModified)}
                  </p>

                  <p className="mt-2 text-xs text-teal-800 dark:text-teal-300 leading-relaxed flex items-start gap-1.5">
                    {item.protectionReasons.includes('temporal') ? (
                      <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    ) : item.protectionReasons.includes('folder_reinforced') ||
                      item.protectionReasons.includes('folder_excluded') ? (
                      <FolderLock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    )}
                    <span>{reasonsText || 'Protección activa'}</span>
                  </p>

                  {item.manualProtected && (
                    <button
                      type="button"
                      onClick={() => setPendingUnlock(item)}
                      className="mt-2.5 min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ShieldOff className="w-3.5 h-3.5" />
                      Retirar protección manual
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Confirmation dialog before lifting manual protection (§10.4) */}
      {pendingUnlock && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  ¿Retirar protección manual?
                </h3>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  <strong>{pendingUnlock.name}</strong> volverá a evaluarse según las reglas automáticas y la protección de carpeta o antigüedad. No se eliminará ningún archivo.
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingUnlock(null)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onRemoveManualProtection(pendingUnlock.id);
                  setPendingUnlock(null);
                }}
                className="min-h-[42px] px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium cursor-pointer"
              >
                Confirmar retirada
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

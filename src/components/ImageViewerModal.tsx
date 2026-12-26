import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ImageRecord } from '../types';
import { formatBytes, formatDateTimeEs } from '../lib/format';
import { PROTECTION_REASON_LABELS } from '../constants';
import { ScoreMeterBar } from './VisualWidgets';

interface ImageViewerModalProps {
  record: ImageRecord;
  index: number;
  total: number;
  sensitivityThreshold?: number;
  canUndo: boolean;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onKeep: (id: string) => void;
  onProtect: (id: string) => void;
  onMarkDelete: (id: string) => void;
  onFindSimilar: (record: ImageRecord) => void;
  onUndo: () => void;
}

export function ImageViewerModal({
  record,
  index,
  total,
  sensitivityThreshold = 90,
  canUndo,
  onClose,
  onPrev,
  onNext,
  onKeep,
  onProtect,
  onMarkDelete,
  onFindSimilar,
  onUndo,
}: ImageViewerModalProps) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [swipeHint, setSwipeHint] = useState<string | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setSwipeHint(null);
  }, [record.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') onPrev();
      else if (e.key === 'ArrowRight') onNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onPrev, onNext]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (zoom > 1 || e.touches.length !== 1) return;
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStart.current || zoom > 1 || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - touchStart.current.x;
    const dy = e.touches[0].clientY - touchStart.current.y;
    setOffset({ x: dx * 0.45, y: dy * 0.45 });
    if (dx > 70) setSwipeHint('Conservar');
    else if (dx < -70) setSwipeHint(record.isProtected ? 'Protegida' : 'Marcar para eliminar');
    else if (dy < -70) setSwipeHint('Proteger');
    else setSwipeHint(null);
  };

  const handleTouchEnd = () => {
    if (!touchStart.current || zoom > 1) return;
    const dx = offset.x / 0.45;
    const dy = offset.y / 0.45;
    if (dx > 90) onKeep(record.id);
    else if (dx < -90 && !record.isProtected) onMarkDelete(record.id);
    else if (dy < -90) onProtect(record.id);
    touchStart.current = null;
    setOffset({ x: 0, y: 0 });
    setSwipeHint(null);
  };

  const textMetrics = record.signals?.text;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/95 text-slate-100 flex flex-col lg:flex-row">
      {/* Main Image Canvas */}
      <div
        className="relative flex-1 flex flex-col min-h-[52vh] lg:min-h-screen overflow-hidden"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* Top Controls */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 bg-gradient-to-b from-black/70 to-transparent z-10">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar vista ampliada"
              className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <span className="text-xs font-mono tabular-nums text-slate-300">
              {index + 1} / {total}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {canUndo && (
              <button
                type="button"
                onClick={onUndo}
                className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Deshacer
              </button>
            )}
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
              aria-label="Reducir zoom"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(1))))}
              aria-label="Ampliar zoom"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Image Stage */}
        <div className="flex-1 flex items-center justify-center relative px-12 pb-6 overflow-hidden">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Imagen anterior"
            className="absolute left-3 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer z-10"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          {record.objectUrl ? (
            <img
              src={record.objectUrl}
              alt={record.name}
              style={{
                transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
                transition: touchStart.current ? 'none' : 'transform 180ms ease-out',
              }}
              className="max-h-[75vh] max-w-full object-contain rounded-lg select-none"
              draggable={false}
              onWheel={(e) => {
                e.preventDefault();
                setZoom((z) => Math.max(1, Math.min(4, Number((z + (e.deltaY < 0 ? 0.25 : -0.25)).toFixed(2)))));
              }}
            />
          ) : (
            <div className="text-sm text-slate-400">Vista previa no disponible tras recargar la sesión</div>
          )}

          {swipeHint && (
            <div className="absolute top-6 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-black/80 text-white text-sm font-medium border border-white/20">
              {swipeHint}
            </div>
          )}

          <button
            type="button"
            onClick={onNext}
            aria-label="Imagen siguiente"
            className="absolute right-3 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer z-10"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </div>

        <p className="lg:hidden text-center text-[11px] text-slate-400 pb-2 px-4">
          Gestos: derecha conservar · izquierda marcar · arriba proteger
        </p>
      </div>

      {/* Side Inspector Panel */}
      <aside className="lg:w-96 lg:shrink-0 bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-800 p-5 flex flex-col justify-between max-h-[48vh] lg:max-h-screen overflow-y-auto gap-5">
        <div className="space-y-4">
          <div>
            <p className="text-xs text-teal-300 font-medium">{record.contentTag}</p>
            <h2 className="mt-1 text-base font-semibold text-white break-all">{record.name}</h2>
            <p className="mt-1 text-xs text-slate-400 break-words">
              {record.folder} · {formatBytes(record.size)} · {record.width > 0 ? `${record.width}×${record.height}` : 'Resolución desconocida'}
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              {formatDateTimeEs(record.createdAt || record.lastModified)}
            </p>
          </div>

          <div className="rounded-xl bg-slate-800/80 border border-slate-700/70 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-300">Puntuación orientativa de trabajo</span>
              <span className="text-lg font-mono tabular-nums font-semibold text-white">
                {record.score} / 100
              </span>
            </div>
            <ScoreMeterBar score={record.score} threshold={sensitivityThreshold} />
            <p className="text-xs text-slate-200 leading-relaxed">{record.explanation}</p>
            {textMetrics && (
              <p className="text-[11px] font-mono tabular-nums text-slate-400 pt-1 border-t border-slate-700/70">
                ~{textMetrics.estimatedWords} palabras est. · {textMetrics.estimatedLines} líneas · {Math.round(textMetrics.coverageRatio * 100)}% área texto
              </p>
            )}
          </div>

          {record.protectionReasons.length > 0 && (
            <div className="text-xs text-teal-200 leading-relaxed">
              <span className="font-semibold text-teal-300">Protecciones activas: </span>
              {record.protectionReasons.map((r) => PROTECTION_REASON_LABELS[r]).join(' · ')}
            </div>
          )}

          {record.contributions.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-300">Desglose de señales</p>
              <ul className="divide-y divide-slate-800 text-xs">
                {record.contributions.map((c) => (
                  <li key={c.key} className="py-1.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-slate-200">{c.label}</p>
                      {c.detail && <p className="text-[11px] text-slate-400">{c.detail}</p>}
                    </div>
                    <span
                      className={`font-mono tabular-nums shrink-0 font-medium ${
                        c.delta < 0 ? 'text-teal-300' : 'text-rose-300'
                      }`}
                    >
                      {c.delta > 0 ? `+${c.delta}` : c.delta}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Direct Actions */}
        <div className="space-y-2 pt-3 border-t border-slate-800">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onKeep(record.id)}
              className="min-h-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              Conservar
            </button>
            <button
              type="button"
              onClick={() => onProtect(record.id)}
              className="min-h-[44px] px-3 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              {record.manualProtected ? 'Protegida' : 'Proteger'}
            </button>
          </div>

          <button
            type="button"
            disabled={record.isProtected}
            onClick={() => onMarkDelete(record.id)}
            className="w-full min-h-[44px] px-4 rounded-xl bg-rose-700 hover:bg-rose-600 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            {record.isProtected
              ? 'Protegida (no seleccionable)'
              : record.selected
                ? 'Desmarcar selección'
                : 'Seleccionar para eliminar'}
          </button>

          <button
            type="button"
            onClick={() => onFindSimilar(record)}
            className="w-full min-h-[42px] px-4 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Copy className="w-4 h-4" />
            Buscar imágenes similares a esta
          </button>
        </div>
      </aside>
    </div>
  );
}

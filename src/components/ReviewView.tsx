import { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  CheckSquare,
  Copy,
  Eye,
  FileWarning,
  Layers,
  LayoutGrid,
  Lock,
  Search,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  FolderSummary,
  GroupByMode,
  ImageRecord,
  ReviewFilter,
  SortByMode,
} from '../types';
import { formatBytes, formatMonthYearEs } from '../lib/format';
import { FOLDER_LEVEL_LABELS } from '../constants';
import { FolderTypeIcon } from './VisualWidgets';

interface ReviewViewProps {
  records: ImageRecord[];
  folders: FolderSummary[];
  activeFolder: string;
  onChangeActiveFolder: (folder: string) => void;
  guidedQueueMode: boolean;
  onExitGuidedQueue: () => void;
  onMarkFolderReviewed: (folderName: string) => void;
  onSkipFolder: (folderName: string) => void;
  onProtectFolder: (folderName: string) => void;
  filter: ReviewFilter;
  onChangeFilter: (f: ReviewFilter) => void;
  columns: number;
  onChangeColumns: (cols: number) => void;
  similarReference: ImageRecord | null;
  similarScores: Map<string, number>;
  onClearSimilarRef: () => void;
  onToggleSelect: (id: string, forceValue?: boolean) => void;
  onBulkSelectAll: (visibleIds: string[]) => void;
  onBulkDeselectAll: (visibleIds: string[]) => void;
  onBulkInvertSelection: (visibleIds: string[]) => void;
  onPreselectCandidates: () => void;
  onProtectSelected: () => void;
  onToggleProtectOne: (id: string) => void;
  onOpenViewer: (record: ImageRecord, scopedList?: ImageRecord[]) => void;
  onFindSimilar: (record: ImageRecord) => void;
  onOpenConfirmTrash: () => void;
  simulationMode: boolean;
}

const FILTER_TABS: Array<{ id: ReviewFilter; label: string; icon: typeof LayoutGrid }> = [
  { id: 'all', label: 'Todas', icon: LayoutGrid },
  { id: 'candidate', label: 'Candidatas', icon: Trash2 },
  { id: 'review', label: 'Revisión', icon: FileWarning },
  { id: 'duplicates', label: 'Duplicados', icon: Copy },
  { id: 'similar', label: 'Similares', icon: Layers },
];

export function ReviewView({
  records,
  folders,
  activeFolder,
  onChangeActiveFolder,
  guidedQueueMode,
  onExitGuidedQueue,
  onMarkFolderReviewed,
  onSkipFolder,
  onProtectFolder,
  filter,
  onChangeFilter,
  columns,
  onChangeColumns,
  similarReference,
  similarScores,
  onClearSimilarRef,
  onToggleSelect,
  onBulkSelectAll,
  onBulkDeselectAll,
  onBulkInvertSelection,
  onPreselectCandidates,
  onProtectSelected,
  onToggleProtectOne,
  onOpenViewer,
  onFindSimilar,
  onOpenConfirmTrash,
  simulationMode,
}: ReviewViewProps) {
  const [groupBy, setGroupBy] = useState<GroupByMode>('none');
  const [sortBy, setSortBy] = useState<SortByMode>('score');
  const [searchQuery, setSearchQuery] = useState('');

  // Pinch-to-zoom state
  const pinchStartDist = useRef<number | null>(null);
  const pinchStartCols = useRef<number>(columns);

  // Drag-to-select state
  const isDraggingSelect = useRef(false);
  const dragTargetState = useRef(true);
  const visitedDragIds = useRef<Set<string>>(new Set());

  // Long press timer for mobile enlarged view
  const longPressTimer = useRef<number | null>(null);
  const longPressTriggered = useRef(false);

  const activeRecords = useMemo(() => records.filter((r) => !r.inTrash), [records]);

  const currentFolderIndex = useMemo(
    () => (activeFolder !== '__all__' ? folders.findIndex((f) => f.name === activeFolder) : -1),
    [folders, activeFolder]
  );
  const currentFolderSummary = currentFolderIndex >= 0 ? folders[currentFolderIndex] : null;
  const remainingFoldersCount = useMemo(
    () => folders.filter((f) => f.included && f.queueStatus === 'pending').length,
    [folders]
  );

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = activeRecords.filter((r) => {
      if (filter === 'similar_ref' && similarReference) {
        return similarScores.has(r.id);
      }
      if (filter === 'candidate') return r.category === 'candidate' && !r.isProtected;
      if (filter === 'review') return r.category === 'review' && !r.isProtected;
      if (filter === 'duplicates') return Boolean(r.duplicateGroupId);
      if (filter === 'similar') return Boolean(r.similarityGroupId);
      return true;
    });

    if (activeFolder !== '__all__') {
      list = list.filter((r) => r.folder === activeFolder);
    }

    if (q) {
      list = list.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.folder.toLowerCase().includes(q) ||
          r.contentTag.toLowerCase().includes(q) ||
          r.explanation.toLowerCase().includes(q)
      );
    }

    return [...list].sort((a, b) => {
      if (filter === 'similar_ref') {
        return (similarScores.get(b.id) || 0) - (similarScores.get(a.id) || 0);
      }
      if (filter === 'duplicates' && a.duplicateGroupId !== b.duplicateGroupId) {
        return (a.duplicateGroupId || '').localeCompare(b.duplicateGroupId || '');
      }
      if (sortBy === 'score') return b.score - a.score;
      if (sortBy === 'size') return b.size - a.size;
      if (sortBy === 'date') return (b.createdAt || b.lastModified) - (a.createdAt || a.lastModified);
      return a.name.localeCompare(b.name, 'es');
    });
  }, [activeRecords, filter, activeFolder, searchQuery, sortBy, similarReference, similarScores]);

  const groupedSections = useMemo(() => {
    if (groupBy === 'none') {
      return [{ key: 'all', title: '', items: filteredRecords }];
    }
    const map = new Map<string, ImageRecord[]>();
    for (const r of filteredRecords) {
      let key = 'General';
      if (groupBy === 'date') key = formatMonthYearEs(r.createdAt || r.lastModified);
      else if (groupBy === 'folder') key = r.folder;
      else if (groupBy === 'content') key = r.contentTag;
      else if (groupBy === 'similarity') {
        key = r.duplicateGroupId
          ? `Duplicado exacto (${r.duplicateGroupId.split('_')[1] || 'grupo'})`
          : r.similarityGroupId
            ? `Grupo similar (${r.similarityGroupId.split('_')[1] || 'grupo'})`
            : 'Sin grupo de similitud';
      }
      const arr = map.get(key) ?? [];
      arr.push(r);
      map.set(key, arr);
    }
    return Array.from(map.entries()).map(([title, items]) => ({ key: title, title, items }));
  }, [filteredRecords, groupBy]);

  const selectedRecords = useMemo(
    () => activeRecords.filter((r) => r.selected && !r.isProtected),
    [activeRecords]
  );
  const selectedBytes = selectedRecords.reduce((acc, r) => acc + r.size, 0);
  const visibleSelectableIds = filteredRecords
    .filter((r) => !r.isProtected)
    .map((r) => r.id);

  // Pinch-to-zoom handlers
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist.current = Math.hypot(dx, dy);
      pinchStartCols.current = columns;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartDist.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / pinchStartDist.current;
      // Pellizcar hacia fuera (ratio > 1) -> menos columnas (miniaturas más grandes)
      const deltaCols = Math.round((1 - ratio) * 4);
      const next = Math.max(2, Math.min(8, pinchStartCols.current + deltaCols));
      if (next !== columns) onChangeColumns(next);
    }
  };

  const handleTouchEnd = () => {
    pinchStartDist.current = null;
  };

  const startDragPointer = (item: ImageRecord) => {
    if (item.isProtected) return;
    isDraggingSelect.current = true;
    dragTargetState.current = !item.selected;
    visitedDragIds.current = new Set([item.id]);
  };

  const endDragPointer = () => {
    isDraggingSelect.current = false;
    visitedDragIds.current.clear();
  };

  const gridStyle = {
    gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
  };

  return (
    <div
      className="space-y-4 pb-20"
      onPointerUp={endDragPointer}
      onPointerLeave={endDragPointer}
    >
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 inline-flex items-center justify-center shrink-0">
            <LayoutGrid className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Revisión masiva
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Toca para seleccionar · Mantén pulsado o pulsa el ojo para ampliar
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onPreselectCandidates}
          className="self-start sm:self-auto min-h-[40px] px-3.5 rounded-xl border border-teal-700/30 dark:border-teal-500/40 bg-teal-50 dark:bg-teal-950/40 hover:bg-teal-100 dark:hover:bg-teal-950/70 text-teal-900 dark:text-teal-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          Preseleccionar candidatas
        </button>
      </div>

      {/* Guided Folder Queue Banner */}
      {guidedQueueMode && currentFolderSummary && (
        <section className="rounded-2xl border border-teal-200 dark:border-teal-800 bg-teal-50/60 dark:bg-teal-950/35 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-3 min-w-0">
              <FolderTypeIcon folderName={currentFolderSummary.name} size="md" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-teal-800 dark:text-teal-300">
                  Carpeta {currentFolderIndex + 1} de {folders.length} · De más a menos imágenes ({remainingFoldersCount} pendientes)
                </p>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                  {currentFolderSummary.name}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                  {currentFolderSummary.count} imágenes · {formatBytes(currentFolderSummary.totalBytes)} · {FOLDER_LEVEL_LABELS[currentFolderSummary.protectionLevel]}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onExitGuidedQueue}
              className="self-start sm:self-auto min-h-[36px] px-3 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              Ver todas
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (filteredRecords.length > 0) onOpenViewer(filteredRecords[0], filteredRecords);
              }}
              disabled={filteredRecords.length === 0}
              className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Eye className="w-3.5 h-3.5" />
              Revisar una a una
            </button>
            <button
              type="button"
              onClick={() => onMarkFolderReviewed(currentFolderSummary.name)}
              className="min-h-[40px] px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Marcar revisada y siguiente</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onSkipFolder(currentFolderSummary.name)}
              className="min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
              Omitir y siguiente
            </button>
            <button
              type="button"
              onClick={() => onProtectFolder(currentFolderSummary.name)}
              className="min-h-[40px] px-3 rounded-xl border border-teal-700/30 dark:border-teal-600/50 text-xs font-medium text-teal-800 dark:text-teal-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Proteger carpeta
            </button>
          </div>
        </section>
      )}

      {/* Similar Reference Banner */}
      {filter === 'similar_ref' && similarReference && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/30 p-3.5 text-sm">
          <div className="flex items-center gap-3 min-w-0">
            {similarReference.objectUrl && (
              <img
                src={similarReference.objectUrl}
                alt={similarReference.name}
                className="w-10 h-10 rounded-lg object-cover shrink-0 border border-indigo-200 dark:border-indigo-700"
              />
            )}
            <div className="min-w-0">
              <p className="text-xs font-medium text-indigo-800 dark:text-indigo-200">
                Imágenes similares a:
              </p>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {similarReference.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClearSimilarRef}
            className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            Quitar
          </button>
        </div>
      )}

      {/* Filter Tabs with Icons */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 overflow-x-auto">
        {FILTER_TABS.map((t) => {
          const Icon = t.icon;
          const active = filter === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeFilter(t.id)}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Controls Bar: Search, Folder, Group, Sort, Columns (2-8) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-3.5 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar nombre, carpeta o motivo…"
              aria-label="Buscar imágenes"
              className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <select
            value={activeFolder}
            onChange={(e) => onChangeActiveFolder(e.target.value)}
            aria-label="Filtrar por carpeta"
            className="md:col-span-3 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="__all__">Todas las carpetas</option>
            {folders.map((f) => (
              <option key={f.name} value={f.name}>
                {f.name} ({f.count})
              </option>
            ))}
          </select>

          <select
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value as GroupByMode)}
            aria-label="Agrupar por"
            className="md:col-span-2 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="none">Sin agrupar</option>
            <option value="date">Por fecha</option>
            <option value="folder">Por carpeta</option>
            <option value="content">Por contenido</option>
            <option value="similarity">Por similitud</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortByMode)}
            aria-label="Ordenar por"
            className="md:col-span-3 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="score">Ordenar: Puntuación</option>
            <option value="size">Ordenar: Tamaño</option>
            <option value="date">Ordenar: Antigüedad</option>
            <option value="name">Ordenar: Nombre</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          {/* Bulk Select Actions (respecting protections) */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onBulkSelectAll(visibleSelectableIds)}
              className="min-h-[38px] px-3 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              Seleccionar todas
            </button>
            <button
              type="button"
              onClick={() => onBulkDeselectAll(visibleSelectableIds)}
              className="min-h-[38px] px-3 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5" />
              Deseleccionar
            </button>
            <button
              type="button"
              onClick={() => onBulkInvertSelection(visibleSelectableIds)}
              className="min-h-[38px] px-3 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
            >
              Invertir selección
            </button>
          </div>

          {/* Grid Columns Slider (2..8) */}
          <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400">
            <label htmlFor="grid-cols" className="whitespace-nowrap font-medium">
              Columnas: <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{columns}</span>
            </label>
            <input
              id="grid-cols"
              type="range"
              min={2}
              max={8}
              step={1}
              value={columns}
              onChange={(e) => onChangeColumns(Number(e.target.value))}
              className="w-24 accent-teal-700 dark:accent-teal-400 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* Results Count */}
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 px-1">
        <span className="tabular-nums">
          Mostrando {filteredRecords.length} imágenes ({visibleSelectableIds.length} seleccionables · protegidas excluidas)
        </span>
      </div>

      {/* Thumbnail Grid */}
      {filteredRecords.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No hay imágenes en esta vista
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Prueba otro filtro o añade carpetas de tu galería desde Inicio.
          </p>
        </div>
      ) : (
        <div
          className="space-y-6 select-none"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          {groupedSections.map((section) => (
            <div key={section.key} className="space-y-2.5">
              {section.title && (
                <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 px-1">
                  {section.title}{' '}
                  <span className="text-xs font-normal font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    ({section.items.length})
                  </span>
                </h2>
              )}

              <div className="grid gap-2" style={gridStyle}>
                {section.items.map((item) => {
                  const isSel = item.selected && !item.isProtected;
                  const simScore = similarScores.get(item.id);
                  const compactTile = columns >= 6;
                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSel}
                      aria-label={`${item.name}, ${item.isProtected ? 'protegida' : isSel ? 'seleccionada' : 'no seleccionada'}, puntuación ${item.score}`}
                      onPointerDown={(e) => {
                        if ((e.target as HTMLElement).closest('button')) return;
                        longPressTriggered.current = false;
                        longPressTimer.current = window.setTimeout(() => {
                          longPressTriggered.current = true;
                          onOpenViewer(item, filteredRecords);
                        }, 420);
                        startDragPointer(item);
                      }}
                      onPointerUp={() => {
                        if (longPressTimer.current) {
                          clearTimeout(longPressTimer.current);
                          longPressTimer.current = null;
                        }
                      }}
                      onPointerEnter={() => {
                        if (
                          isDraggingSelect.current &&
                          !item.isProtected &&
                          !visitedDragIds.current.has(item.id)
                        ) {
                          visitedDragIds.current.add(item.id);
                          onToggleSelect(item.id, dragTargetState.current);
                        }
                      }}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('button')) return;
                        if (longPressTriggered.current) {
                          longPressTriggered.current = false;
                          return;
                        }
                        if (item.isProtected) {
                          onOpenViewer(item, filteredRecords);
                        } else {
                          onToggleSelect(item.id);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          if (item.isProtected) onOpenViewer(item, filteredRecords);
                          else onToggleSelect(item.id);
                        }
                      }}
                      className={`group relative aspect-square rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 transition-transform ${
                        isSel
                          ? 'ring-2 ring-rose-600 dark:ring-rose-400 scale-[0.97]'
                          : item.isProtected
                            ? 'ring-1 ring-teal-600/40 dark:ring-teal-500/40'
                            : 'ring-1 ring-slate-200/80 dark:ring-slate-700/70'
                      }`}
                    >
                      {item.objectUrl ? (
                        <img
                          src={item.objectUrl}
                          alt={item.name}
                          loading="lazy"
                          draggable={false}
                          referrerPolicy="no-referrer"
                          className={`w-full h-full object-cover ${isSel ? 'opacity-80' : ''}`}
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                          <span className="text-[11px] font-medium line-clamp-2">{item.name}</span>
                        </div>
                      )}

                      {/* Contrast scrim */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/35 pointer-events-none" />

                      {/* Top-left selection / protection indicator (never hue-only) */}
                      <div className="absolute top-1.5 left-1.5 flex items-center gap-1">
                        {item.isProtected ? (
                          <span
                            title="Protegida"
                            className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-teal-700/95 text-white shadow-sm"
                          >
                            <Lock className="w-3.5 h-3.5" />
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center justify-center w-6 h-6 rounded-md border transition-colors ${
                              isSel
                                ? 'bg-rose-600 border-white text-white'
                                : 'bg-black/45 border-white/80 text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                        )}
                      </div>

                      {/* Top-right quick affordances (lock + expand) on comfortable density */}
                      {!compactTile && (
                        <div className="absolute top-1 right-1 flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleProtectOne(item.id);
                            }}
                            aria-label={item.manualProtected ? 'Quitar protección manual' : 'Proteger imagen'}
                            title={item.manualProtected ? 'Protegida manualmente' : 'Proteger'}
                            className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-md bg-black/50 hover:bg-black/75 text-white transition-colors cursor-pointer"
                          >
                            <ShieldCheck className={`w-3.5 h-3.5 ${item.manualProtected ? 'text-teal-300' : 'text-white'}`} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenViewer(item, filteredRecords);
                            }}
                            aria-label="Ver ampliada"
                            title="Ampliar"
                            className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-md bg-black/50 hover:bg-black/75 text-white transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {/* Bottom info line */}
                      {!compactTile && (
                        <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-end justify-between gap-1 text-white">
                          <div className="min-w-0 leading-tight">
                            <p className="text-[11px] font-mono tabular-nums font-semibold">
                              {filter === 'similar_ref' && simScore !== undefined
                                ? `${simScore}% sim.`
                                : `${item.score}/100`}
                            </p>
                            <p className="text-[10px] text-white/85 truncate">
                              {item.duplicateGroupId
                                ? item.isDuplicateKeeper
                                  ? 'Original'
                                  : 'Duplicado'
                                : item.category === 'candidate'
                                  ? 'Candidata'
                                  : item.category === 'review'
                                    ? 'Revisión'
                                    : item.isProtected
                                      ? 'Protegida'
                                      : 'Conservar'}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onFindSimilar(item);
                            }}
                            aria-label="Buscar imágenes similares a esta"
                            title="Buscar similares"
                            className="min-h-[26px] min-w-[26px] inline-flex items-center justify-center rounded-md bg-black/50 hover:bg-black/75 text-white cursor-pointer shrink-0"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Fixed Bottom Selection Bar (positioned cleanly above mobile tab bar) */}
      {selectedRecords.length > 0 && (
        <div className="fixed bottom-14 lg:bottom-4 left-0 right-0 lg:left-64 z-30 px-3 sm:px-6 pointer-events-none">
          <div className="max-w-3xl mx-auto pointer-events-auto rounded-2xl border border-slate-300 dark:border-slate-700 bg-white/95 dark:bg-[#131B24]/95 backdrop-blur-md shadow-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {selectedRecords.length} seleccionadas · {formatBytes(selectedBytes)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {simulationMode ? 'Simulación segura: no borra archivos reales' : 'Se pedirá confirmación antes de mover'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onProtectSelected}
                className="min-h-[42px] px-3.5 rounded-xl border border-teal-700/30 dark:border-teal-500/40 bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Proteger</span>
              </button>

              <button
                type="button"
                onClick={onOpenConfirmTrash}
                className="min-h-[42px] px-4 rounded-xl bg-rose-700 hover:bg-rose-800 dark:bg-rose-600 dark:hover:bg-rose-500 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Enviar a papelera</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

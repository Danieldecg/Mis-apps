import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  FileWarning,
  FolderCog,
  FolderOpen,
  FolderSearch,
  HardDrive,
  Images,
  Layers,
  Lock,
  Pause,
  Play,
  RefreshCw,
  ScanSearch,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Square,
  Trash2,
  Upload,
  WifiOff,
} from 'lucide-react';
import {
  AppSettings,
  EvaluationStats,
  FolderSummary,
  ImageRecord,
  ScanProgress,
  TabRoute,
} from '../types';
import {
  formatBytes,
  formatDateTimeEs,
  formatDurationEs,
} from '../lib/format';
import { computeRecoverableBytes } from '../lib/classifier';
import { FOLDER_LEVEL_LABELS, SENSITIVITY_CONFIG } from '../constants';
import {
  CategoryStackedBar,
  FolderTypeIcon,
  StorageDonutGauge,
} from './VisualWidgets';

interface HomeViewProps {
  records: ImageRecord[];
  folders: FolderSummary[];
  settings: AppSettings;
  scanProgress: ScanProgress;
  evalStats: EvaluationStats;
  hasFileSystemAccess: boolean;
  hasSavedRootHandle: boolean;
  onPickFolder: () => void;
  onRescanSavedRoot: () => void;
  onPickFiles: (files: FileList | File[]) => void;
  onAnalyzeAll: () => void;
  onAnalyzeNewOnly: () => void;
  onPauseScan: () => void;
  onResumeScan: () => void;
  onCancelScan: () => void;
  onStartCleanup: () => void;
  onOpenFolderQueue: (folderName: string, openOneByOne?: boolean) => void;
  onSkipFolder: (folderName: string) => void;
  onProtectFolder: (folderName: string) => void;
  onMarkFolderReviewed: (folderName: string) => void;
  onResetFolderQueue: () => void;
  onNavigateTab: (tab: TabRoute, reviewFilter?: 'all' | 'candidate' | 'review' | 'duplicates' | 'similar') => void;
  onToggleSimulation: (enabled: boolean) => void;
}

const HERO_IMAGE_URL = '/src/assets/images/gallery_shield_hero_1798305297587.jpg';

export function HomeView({
  records,
  folders,
  settings,
  scanProgress,
  evalStats,
  hasFileSystemAccess,
  hasSavedRootHandle,
  onPickFolder,
  onRescanSavedRoot,
  onPickFiles,
  onAnalyzeAll,
  onAnalyzeNewOnly,
  onPauseScan,
  onResumeScan,
  onCancelScan,
  onStartCleanup,
  onOpenFolderQueue,
  onSkipFolder,
  onProtectFolder,
  onMarkFolderReviewed,
  onResetFolderQueue,
  onNavigateTab,
  onToggleSimulation,
}: HomeViewProps) {
  const folderInputRef = useRef<HTMLInputElement>(null);
  const filesInputRef = useRef<HTMLInputElement>(null);
  const [draggingOver, setDraggingOver] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const activeRecords = records.filter((r) => !r.inTrash);
  const totalBytes = activeRecords.reduce((acc, r) => acc + r.size, 0);
  const pendingCount = activeRecords.filter((r) => r.processingState === 'pending').length;
  const candidateCount = activeRecords.filter((r) => r.category === 'candidate' && !r.isProtected).length;
  const reviewCount = activeRecords.filter((r) => r.category === 'review' && !r.isProtected).length;
  const protectedCount = activeRecords.filter((r) => r.isProtected).length;
  const keepCount = activeRecords.filter((r) => r.category === 'keep' && !r.isProtected).length;

  const protectedBytes = activeRecords.filter((r) => r.isProtected).reduce((acc, r) => acc + r.size, 0);
  const reviewBytes = activeRecords
    .filter((r) => r.category === 'review' && !r.isProtected)
    .reduce((acc, r) => acc + r.size, 0);

  const duplicateGroups = new Set(
    activeRecords.filter((r) => r.duplicateGroupId).map((r) => r.duplicateGroupId!)
  );
  const removableDuplicates = activeRecords.filter(
    (r) => r.duplicateGroupId && !r.isDuplicateKeeper
  ).length;
  const similarGroups = new Set(
    activeRecords.filter((r) => r.similarityGroupId).map((r) => r.similarityGroupId!)
  );
  const recoverable = computeRecoverableBytes(activeRecords);
  const sensitivityInfo = SENSITIVITY_CONFIG[settings.sensitivity];
  const maxFolderCount = Math.max(1, ...folders.map((f) => f.count));

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDraggingOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onPickFiles(e.dataTransfer.files);
    }
  };

  const progressPct =
    scanProgress.total > 0
      ? Math.min(100, Math.round((scanProgress.processed / scanProgress.total) * 100))
      : 0;

  return (
    <div
      className="space-y-6"
      onDragOver={(e) => {
        e.preventDefault();
        if (!draggingOver) setDraggingOver(true);
      }}
      onDragLeave={() => setDraggingOver(false)}
      onDrop={handleDrop}
    >
      <input
        ref={folderInputRef}
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        webkitdirectory=""
        onChange={(e) => {
          if (e.target.files?.length) {
            onPickFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <input
        ref={filesInputRef}
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            onPickFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Top Heading + Simulation Switch */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="w-11 h-11 rounded-2xl bg-teal-100 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 inline-flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
              Resumen de tu galería
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              100% local sin conexión · Modo {sensitivityInfo.label.toLowerCase()} (≥ {sensitivityInfo.threshold})
              {settings.temporalProtectionDays > 0 &&
                ` · Protege últimos ${settings.temporalProtectionDays} días`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onToggleSimulation(!settings.simulationMode)}
          className={`self-start sm:self-auto min-h-[42px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            settings.simulationMode
              ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-950/80'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>{settings.simulationMode ? 'Modo simulación: Activo' : 'Modo simulación: Desactivado'}</span>
        </button>
      </div>

      {sensitivityInfo.warning && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300/80 dark:border-amber-700/70 bg-amber-50/80 dark:bg-amber-950/30 p-4 text-sm text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{sensitivityInfo.warning}</span>
        </div>
      )}

      {draggingOver && (
        <div className="rounded-2xl border-2 border-dashed border-teal-600 dark:border-teal-400 bg-teal-50/80 dark:bg-teal-950/40 p-8 text-center">
          <Upload className="w-8 h-8 mx-auto text-teal-700 dark:text-teal-300" />
          <p className="mt-2 text-sm font-medium text-teal-900 dark:text-teal-100">
            Suelta tus carpetas o fotografías para añadirlas al análisis local
          </p>
        </div>
      )}

      {/* Live Scan Progress Card */}
      {scanProgress.active && (
        <section
          aria-live="polite"
          className="rounded-2xl border border-teal-200 dark:border-teal-800/80 bg-white dark:bg-[#131B24] p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-teal-100 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 inline-flex items-center justify-center shrink-0">
                <ScanSearch className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Fase {scanProgress.phase} de 3 · {scanProgress.phaseLabel}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-md">
                  {scanProgress.currentFile || 'Preparando lote local…'}
                </p>
              </div>
            </div>
            <div className="text-sm font-mono tabular-nums font-semibold text-teal-800 dark:text-teal-300">
              {scanProgress.processed} / {scanProgress.total} ({progressPct}%)
            </div>
          </div>

          <div className="h-3 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden p-0.5">
            <div
              className="h-full rounded-full bg-teal-600 dark:bg-teal-400 transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
              <span>Restantes: {Math.max(0, scanProgress.total - scanProgress.processed)}</span>
              {scanProgress.estimatedRemainingMs ? (
                <span>· Estimado: {formatDurationEs(scanProgress.estimatedRemainingMs)}</span>
              ) : null}
              {scanProgress.errors > 0 && (
                <span className="text-amber-700 dark:text-amber-300">
                  · Omitidas: {scanProgress.errors}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {scanProgress.paused ? (
                <button
                  type="button"
                  onClick={onResumeScan}
                  className="min-h-[40px] px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Reanudar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onPauseScan}
                  className="min-h-[40px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5" />
                  Pausar
                </button>
              )}
              <button
                type="button"
                onClick={onCancelScan}
                className="min-h-[40px] px-3.5 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                Cancelar
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Visual Split Hero Empty State */}
      {activeRecords.length === 0 ? (
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-7 p-6 sm:p-9 flex flex-col justify-center">
              <h2 className="text-xl sm:text-2xl lg:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                Escanea automáticamente todas tus carpetas y subcarpetas
              </h2>
              <p className="mt-3 text-sm sm:text-[15px] leading-relaxed text-slate-600 dark:text-slate-400">
                Concede acceso una sola vez a tu carpeta raíz (por ejemplo DCIM, Imágenes o almacenamiento interno). La aplicación rastrea cada subcarpeta automáticamente y te las ofrece <strong>de más a menos imágenes</strong> para limpiarlas rápido y sin riesgo.
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                {hasSavedRootHandle && (
                  <button
                    type="button"
                    onClick={onRescanSavedRoot}
                    className="min-h-[48px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-[18px] h-[18px]" />
                    <span>
                      Reescanear {settings.rootFolderName ? `«${settings.rootFolderName}»` : 'carpeta guardada'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (hasFileSystemAccess) onPickFolder();
                    else folderInputRef.current?.click();
                  }}
                  className={`min-h-[48px] px-5 rounded-xl text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
                    hasSavedRootHandle
                      ? 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100'
                      : 'bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white'
                  }`}
                >
                  <FolderSearch className="w-[18px] h-[18px]" />
                  <span>{hasSavedRootHandle ? 'Cambiar carpeta raíz' : 'Escanear carpeta raíz y subcarpetas'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => filesInputRef.current?.click()}
                  className="min-h-[48px] px-5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Images className="w-[18px] h-[18px]" />
                  <span>Elegir imágenes sueltas</span>
                </button>
              </div>

              <div className="mt-7 pt-6 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-teal-100 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 inline-flex items-center justify-center shrink-0">
                    <BarChart3 className="w-4 h-4" />
                  </span>
                  <div className="text-xs leading-relaxed">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">Por volumen</p>
                    <p className="text-slate-500 dark:text-slate-400">De más a menos imágenes.</p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 inline-flex items-center justify-center shrink-0">
                    <WifiOff className="w-4 h-4" />
                  </span>
                  <div className="text-xs leading-relaxed">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">100% offline</p>
                    <p className="text-slate-500 dark:text-slate-400">Sin nube ni servidores.</p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 inline-flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" />
                  </span>
                  <div className="text-xs leading-relaxed">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">Seguridad total</p>
                    <p className="text-slate-500 dark:text-slate-400">Simulación por defecto.</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-slate-100 dark:bg-slate-900/80 flex items-center justify-center min-h-[220px] lg:min-h-full overflow-hidden border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800">
              {!heroImgFailed ? (
                <img
                  src={HERO_IMAGE_URL}
                  alt="Ilustración de fotografías personales protegidas por un escudo junto a capturas y documentos organizados"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover dark:opacity-90"
                />
              ) : (
                <div className="p-8 text-center">
                  <ShieldCheck className="w-16 h-16 mx-auto text-teal-700 dark:text-teal-400" />
                  <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
                    Tus fotografías siempre protegidas
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>
      ) : (
        <>
          {/* Visual Storage Ring + Actions Panel */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-6 flex flex-col justify-between gap-5">
              <div className="flex items-center gap-5">
                <StorageDonutGauge
                  totalBytes={totalBytes}
                  recoverableBytes={recoverable.totalBytes}
                  protectedBytes={protectedBytes}
                  reviewBytes={reviewBytes}
                />

                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    Recuperable
                  </p>
                  <p className="mt-1 text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight text-teal-800 dark:text-teal-300">
                    {formatBytes(recoverable.totalBytes)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {recoverable.uniqueIds.size} imágenes únicas
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 inline-flex items-center justify-center shrink-0">
                    <Images className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Accesibles</p>
                    <p className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {activeRecords.length}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 inline-flex items-center justify-center shrink-0">
                    <HardDrive className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Espacio total</p>
                    <p className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatBytes(totalBytes)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 inline-flex items-center justify-center shrink-0">
                    <ScanSearch className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Pendientes</p>
                    <p className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {pendingCount}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 inline-flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Último escaneo</p>
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                      {settings.lastScanAt ? formatDateTimeEs(settings.lastScanAt) : 'Sin completar'}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Primary Actions & Distribution Bar */}
            <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-6 flex flex-col justify-between gap-5">
              <CategoryStackedBar
                candidateCount={candidateCount}
                reviewCount={reviewCount}
                protectedCount={protectedCount}
                keepCount={keepCount}
                totalBytes={totalBytes}
                recoverableBytes={recoverable.totalBytes}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onStartCleanup}
                  className="min-h-[46px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>Comenzar limpieza global</span>
                </button>

                <button
                  type="button"
                  onClick={onAnalyzeNewOnly}
                  disabled={scanProgress.active}
                  className="min-h-[46px] px-4 rounded-xl border border-teal-700/30 dark:border-teal-500/40 bg-teal-50/70 dark:bg-teal-950/30 hover:bg-teal-100/70 dark:hover:bg-teal-950/60 text-teal-900 dark:text-teal-200 text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <ScanSearch className="w-4 h-4 shrink-0" />
                  <span>Analizar nuevas ({pendingCount})</span>
                </button>

                <button
                  type="button"
                  onClick={onAnalyzeAll}
                  disabled={scanProgress.active}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4 shrink-0" />
                  <span>Reanalizar imágenes</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigateTab('settings')}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <FolderCog className="w-4 h-4 shrink-0" />
                  <span>Reglas ({folders.length} carpetas)</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (hasFileSystemAccess) onPickFolder();
                    else folderInputRef.current?.click();
                  }}
                  className="min-h-[38px] px-3 rounded-lg text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>Escanear otra carpeta raíz</span>
                </button>
                <button
                  type="button"
                  onClick={() => filesInputRef.current?.click()}
                  className="min-h-[38px] px-3 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Images className="w-4 h-4" />
                  <span>Añadir imágenes sueltas</span>
                </button>
              </div>
            </section>
          </div>

          {/* 5 Visual Category Cards with Squircle Icon Tiles */}
          <section aria-label="Categorías de análisis" className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => onNavigateTab('review', 'candidate')}
              className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-4 hover:border-rose-300 dark:hover:border-rose-700/70 transition-colors cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 inline-flex items-center justify-center">
                <Trash2 className="w-4 h-4" />
              </span>
              <p className="mt-3 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {candidateCount}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                Candidatas
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Trabajo claro
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('review', 'review')}
              className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-4 hover:border-amber-300 dark:hover:border-amber-700/70 transition-colors cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 inline-flex items-center justify-center">
                <FileWarning className="w-4 h-4" />
              </span>
              <p className="mt-3 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {reviewCount}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                Revisión
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Dudosas o clave
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('protected')}
              className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-4 hover:border-teal-300 dark:hover:border-teal-700/70 transition-colors cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-teal-100 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 inline-flex items-center justify-center">
                <ShieldCheck className="w-4 h-4" />
              </span>
              <p className="mt-3 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {protectedCount}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-teal-800 dark:text-teal-300">
                Protegidas
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                A salvo siempre
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('review', 'duplicates')}
              className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-4 hover:border-sky-300 dark:hover:border-sky-700/70 transition-colors cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-950/70 text-sky-800 dark:text-sky-300 inline-flex items-center justify-center">
                <Copy className="w-4 h-4" />
              </span>
              <p className="mt-3 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {removableDuplicates}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-sky-800 dark:text-sky-300">
                Duplicados
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {duplicateGroups.size} grupos exactos
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('review', 'similar')}
              className="col-span-2 lg:col-span-1 text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-4 hover:border-indigo-300 dark:hover:border-indigo-700/70 transition-colors cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300 inline-flex items-center justify-center">
                <Layers className="w-4 h-4" />
              </span>
              <p className="mt-3 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {similarGroups.size}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-indigo-800 dark:text-indigo-300">
                Similares
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Grupos visuales
              </p>
            </button>
          </section>

          {/* Guided Folder-by-Folder Queue with Proportional Volume Bars & Icons */}
          {(() => {
            const pendingFolders = folders.filter((f) => f.included && f.queueStatus === 'pending');
            const reviewedCount = folders.filter((f) => f.queueStatus === 'reviewed').length;
            const skippedCount = folders.filter((f) => f.queueStatus === 'skipped').length;
            const nextFolder = pendingFolders[0] || null;
            const doneCount = reviewedCount + skippedCount;

            return (
              <section className="rounded-2xl border border-teal-200/90 dark:border-teal-800/80 bg-white dark:bg-[#131B24] p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-teal-100 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 inline-flex items-center justify-center shrink-0">
                      <FolderSearch className="w-5 h-5" />
                    </span>
                    <div>
                      <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                        Limpieza guiada carpeta por carpeta
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                        De más a menos imágenes · {doneCount} de {folders.length} gestionadas
                        {settings.rootFolderName ? ` · Raíz: ${settings.rootFolderName}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {hasSavedRootHandle && (
                      <button
                        type="button"
                        onClick={onRescanSavedRoot}
                        disabled={scanProgress.active}
                        className="min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Reescanear todo
                      </button>
                    )}
                    {doneCount > 0 && (
                      <button
                        type="button"
                        onClick={onResetFolderQueue}
                        className="min-h-[38px] px-3 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Reiniciar cola
                      </button>
                    )}
                  </div>
                </div>

                {nextFolder ? (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <FolderTypeIcon folderName={nextFolder.name} size="lg" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-teal-800 dark:text-teal-300">
                          Siguiente recomendada ({folders.findIndex((f) => f.name === nextFolder.name) + 1} de {folders.length})
                        </p>
                        <h3 className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-slate-100 break-words">
                          {nextFolder.name}
                        </h3>
                        <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400 tabular-nums">
                          {nextFolder.count} imágenes · {formatBytes(nextFolder.totalBytes)} · {nextFolder.candidateCount} candidatas · {nextFolder.protectedCount} protegidas · {FOLDER_LEVEL_LABELS[nextFolder.protectionLevel]}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenFolderQueue(nextFolder.name, false)}
                        className="min-h-[44px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                      >
                        <span>Limpiar esta carpeta</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenFolderQueue(nextFolder.name, true)}
                        className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Eye className="w-4 h-4" />
                        <span>Una a una</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSkipFolder(nextFolder.name)}
                        className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                        <span>Omitir</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onProtectFolder(nextFolder.name)}
                        className="min-h-[44px] px-3 rounded-xl border border-teal-700/30 dark:border-teal-600/50 text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Proteger</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 p-4 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-teal-900 dark:text-teal-200 inline-flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      Has recorrido todas las carpetas incluidas en esta cola.
                    </p>
                    <button
                      type="button"
                      onClick={onResetFolderQueue}
                      className="min-h-[38px] px-3.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium cursor-pointer"
                    >
                      Volver a empezar la cola
                    </button>
                  </div>
                )}

                <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[360px] overflow-y-auto pr-1">
                  {folders.map((folder, idx) => {
                    const widthPct = Math.max(4, Math.round((folder.count / maxFolderCount) * 100));
                    const statusLabel = !folder.included
                      ? 'Excluida'
                      : folder.queueStatus === 'reviewed'
                        ? 'Revisada'
                        : folder.queueStatus === 'skipped'
                          ? 'Omitida'
                          : 'Pendiente';
                    return (
                      <div
                        key={folder.name}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <span className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500 pt-2 w-5 shrink-0">
                            {idx + 1}.
                          </span>
                          <FolderTypeIcon folderName={folder.name} size="sm" />
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                {folder.name}
                              </p>
                              <span className="text-xs font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                                {folder.count} imgs · {formatBytes(folder.totalBytes)}
                              </span>
                            </div>

                            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  !folder.included
                                    ? 'bg-teal-500/60'
                                    : folder.queueStatus === 'reviewed'
                                      ? 'bg-emerald-500'
                                      : folder.candidateCount > 0
                                        ? 'bg-rose-500'
                                        : 'bg-teal-600'
                                }`}
                                style={{ width: `${widthPct}%` }}
                              />
                            </div>

                            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {folder.candidateCount} candidatas · {folder.protectedCount} protegidas · {statusLabel}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 pl-16 sm:pl-0 shrink-0">
                          <button
                            type="button"
                            onClick={() => onOpenFolderQueue(folder.name, false)}
                            className="min-h-[36px] px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-medium cursor-pointer"
                          >
                            Abrir
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenFolderQueue(folder.name, true)}
                            className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer inline-flex items-center gap-1"
                            title="Revisar imágenes una a una"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            1 a 1
                          </button>
                          {folder.queueStatus !== 'reviewed' && folder.included && (
                            <button
                              type="button"
                              onClick={() => onMarkFolderReviewed(folder.name)}
                              aria-label={`Marcar ${folder.name} como revisada`}
                              title="Marcar revisada"
                              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 cursor-pointer"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })()}

          {/* Real Calibration / Evaluation Metrics with Icons */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 inline-flex items-center justify-center shrink-0">
                  <ClipboardCheck className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Evaluación y calibración real
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Estadísticas basadas únicamente en tus revisiones manuales.
                  </p>
                </div>
              </div>
              {settings.lastScanDurationMs ? (
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Último escaneo: {formatDurationEs(settings.lastScanDurationMs)}
                </span>
              ) : null}
            </div>

            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 inline-flex items-center justify-center shrink-0">
                  <Eye className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Revisadas</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {evalStats.totalReviewed}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 inline-flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Descartadas</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {evalStats.confirmedWorkCandidates}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 inline-flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Protegidas</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-teal-800 dark:text-teal-300">
                    {evalStats.manuallyProtected}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 inline-flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Corregidas</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-amber-800 dark:text-amber-300">
                    {evalStats.falsePositivesProtected}
                  </p>
                </div>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

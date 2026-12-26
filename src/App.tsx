import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppSettings,
  DecisionHistoryEntry,
  EvaluationStats,
  FolderConfig,
  FolderProtectionLevel,
  FolderSummary,
  ImageRecord,
  ReviewFilter,
  ScanProgress,
  TabRoute,
  TrashRecord,
} from './types';
import { CLASSIFIER_VERSION, DEFAULT_SETTINGS, SENSITIVITY_CONFIG } from './constants';
import {
  clearAnalysisDataOnly,
  clearRootDirHandle,
  loadAllImageRecords,
  loadEvaluationStats,
  loadFolderConfigs,
  loadRootDirHandle,
  loadSettings,
  loadTrashRecords,
  saveEvaluationStats,
  saveFolderConfigs,
  saveImageRecordsBatch,
  saveRootDirHandle,
  saveSettings,
  saveTrashRecords,
} from './lib/db';
import { analyzeImageFile, computeSha256Hex } from './lib/analyzer';
import {
  findSimilarToReference,
  reclassifyAll,
  resolveFolderConfig,
} from './lib/classifier';
import { detectDeviceCapabilities, isMessagingFolder } from './lib/format';
import { AppShell } from './components/AppShell';
import { HomeView } from './components/HomeView';
import { ReviewView } from './components/ReviewView';
import { ProtectedView } from './components/ProtectedView';
import { SettingsView } from './components/SettingsView';
import { ImageViewerModal } from './components/ImageViewerModal';
import { ConfirmTrashModal } from './components/ConfirmTrashModal';
import { TrashDrawer } from './components/TrashDrawer';

interface RawPickedFile {
  file: File;
  folder: string;
}

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i;

const INITIAL_SCAN: ScanProgress = {
  active: false,
  paused: false,
  cancelled: false,
  phase: 0,
  phaseLabel: '',
  total: 0,
  processed: 0,
  errors: 0,
  currentFile: '',
  startedAt: 0,
};

function deriveFolderFromFile(file: File): string {
  const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
  if (rel && rel.includes('/')) {
    const parts = rel.split('/');
    parts.pop();
    return parts.join('/');
  }
  return 'Archivos seleccionados';
}

function makeRecordId(folder: string, file: File): string {
  return `${folder}::${file.name}::${file.size}::${file.lastModified}`;
}

export default function App() {
  const capabilities = useMemo(() => detectDeviceCapabilities(), []);

  const [activeTab, setActiveTab] = useState<TabRoute>('home');
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [records, setRecords] = useState<ImageRecord[]>([]);
  const [folderConfigMap, setFolderConfigMap] = useState<Map<string, FolderConfig>>(new Map());
  const [trashRecords, setTrashRecords] = useState<TrashRecord[]>([]);
  const [evalStats, setEvalStats] = useState<EvaluationStats>({
    totalReviewed: 0,
    confirmedWorkCandidates: 0,
    falsePositivesProtected: 0,
    manuallyProtected: 0,
    keptManually: 0,
    markedManually: 0,
  });

  const [scanProgress, setScanProgress] = useState<ScanProgress>(INITIAL_SCAN);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [viewerScopeIds, setViewerScopeIds] = useState<string[] | null>(null);
  const [activeFolder, setActiveFolder] = useState<string>('__all__');
  const [guidedQueueMode, setGuidedQueueMode] = useState(false);
  const [savedRootHandle, setSavedRootHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [showConfirmTrash, setShowConfirmTrash] = useState(false);
  const [showTrashDrawer, setShowTrashDrawer] = useState(false);
  const [similarRefId, setSimilarRefId] = useState<string | null>(null);
  const [history, setHistory] = useState<DecisionHistoryEntry[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Runtime-only memory references (never persisted to IndexedDB)
  const fileMapRef = useRef<Map<string, File>>(new Map());
  const objectUrlsRef = useRef<Map<string, string>>(new Map());
  const scanPausedRef = useRef(false);
  const scanCancelledRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3800);
  }, []);

  // Theme sync with @custom-variant dark
  useEffect(() => {
    const applyTheme = () => {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldDark =
        settings.theme === 'dark' || (settings.theme === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', shouldDark);
    };
    applyTheme();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', applyTheme);
    return () => mq.removeEventListener('change', applyTheme);
  }, [settings.theme]);

  // Initial IndexedDB hydration
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [loadedSettings, loadedFolders, loadedRecords, loadedTrash, loadedEval, loadedRoot] =
        await Promise.all([
          loadSettings(),
          loadFolderConfigs(),
          loadAllImageRecords(),
          loadTrashRecords(),
          loadEvaluationStats(),
          loadRootDirHandle(),
        ]);
      if (!mounted) return;
      const fMap = new Map<string, FolderConfig>();
      for (const f of loadedFolders) fMap.set(f.name, f);
      setSettings(loadedSettings);
      setFolderConfigMap(fMap);
      setTrashRecords(loadedTrash);
      setEvalStats(loadedEval);
      setSavedRootHandle(loadedRoot);
      if (loadedRecords.length > 0) {
        setRecords(reclassifyAll(loadedRecords, loadedSettings, fMap));
      }
    })();

    return () => {
      mounted = false;
      for (const url of objectUrlsRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      objectUrlsRef.current.clear();
    };
  }, []);

  // Folder summaries strictly sorted descending by image count (de más a menos imágenes)
  const folderSummaries = useMemo<FolderSummary[]>(() => {
    const map = new Map<string, FolderSummary>();
    for (const r of records) {
      if (r.inTrash) continue;
      const cfg = resolveFolderConfig(r.folder, folderConfigMap);
      const existing = map.get(r.folder) ?? {
        name: r.folder,
        count: 0,
        totalBytes: 0,
        included: cfg.included,
        protectionLevel: cfg.protectionLevel,
        queueStatus: cfg.queueStatus ?? 'pending',
        candidateCount: 0,
        protectedCount: 0,
        isMessagingApp: isMessagingFolder(r.folder),
      };
      existing.count += 1;
      existing.totalBytes += r.size;
      if (r.category === 'candidate' && !r.isProtected) existing.candidateCount += 1;
      if (r.isProtected) existing.protectedCount += 1;
      map.set(r.folder, existing);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || b.totalBytes - a.totalBytes
    );
  }, [records, folderConfigMap]);

  // Run the 3-phase local analysis pipeline
  const runAnalysisPipeline = useCallback(
    async (
      targetRecords: ImageRecord[],
      onlyPending: boolean,
      activeSettings: AppSettings,
      activeFolders: Map<string, FolderConfig>
    ) => {
      const nav = navigator as Navigator & { getBattery?: () => Promise<{ charging: boolean }> };
      if (activeSettings.onlyWhileCharging && typeof nav.getBattery === 'function') {
        try {
          const battery = await nav.getBattery();
          if (!battery.charging) {
            showToast('Análisis pospuesto: conecta el cargador o desactiva "Solo mientras carga" en Ajustes.');
            return;
          }
        } catch {
          // Continuar si el navegador restringe Battery API
        }
      }

      scanPausedRef.current = false;
      scanCancelledRef.current = false;
      const startedAt = Date.now();

      const queue = targetRecords.filter((r) => {
        if (r.inTrash) return false;
        const fc = resolveFolderConfig(r.folder, activeFolders);
        if (!fc.included || fc.protectionLevel === 'excluded') return false;
        if (!fileMapRef.current.has(r.id)) return false;
        if (onlyPending) {
          return r.processingState !== 'analyzed' || r.classifierVersion !== CLASSIFIER_VERSION;
        }
        return true;
      });

      if (queue.length === 0) {
        showToast(
          onlyPending
            ? 'No hay imágenes nuevas pendientes de analizar.'
            : 'Vuelve a seleccionar la carpeta para permitir la lectura local de sus archivos.'
        );
        return;
      }

      const workingMap = new Map<string, ImageRecord>();
      for (const r of targetRecords) workingMap.set(r.id, r);

      // Fase 1: Inventario rápido y detección de colisiones de tamaño para SHA-256
      setScanProgress({
        active: true,
        paused: false,
        cancelled: false,
        phase: 1,
        phaseLabel: 'Inventario rápido y duplicados preliminares',
        total: queue.length,
        processed: 0,
        errors: 0,
        currentFile: '',
        startedAt,
      });

      const sizeCounts = new Map<number, number>();
      for (const r of workingMap.values()) {
        if (!r.inTrash) sizeCounts.set(r.size, (sizeCounts.get(r.size) || 0) + 1);
      }

      // Fase 2: Análisis visual, EXIF, hashing perceptual y SHA-256 selectivo
      let processed = 0;
      let errors = 0;
      const batchToSave: ImageRecord[] = [];

      for (const item of queue) {
        while (scanPausedRef.current && !scanCancelledRef.current) {
          await new Promise((r) => setTimeout(r, 150));
        }
        if (scanCancelledRef.current) break;

        const file = fileMapRef.current.get(item.id);
        if (!file) {
          processed++;
          continue;
        }

        const elapsed = Date.now() - startedAt;
        const avgPerItem = processed > 0 ? elapsed / processed : 0;
        const eta = processed > 2 ? Math.round(avgPerItem * (queue.length - processed)) : undefined;

        setScanProgress({
          active: true,
          paused: false,
          cancelled: false,
          phase: 2,
          phaseLabel: 'Análisis visual, texto estructural y metadatos',
          total: queue.length,
          processed,
          errors,
          currentFile: item.name,
          startedAt,
          estimatedRemainingMs: eta,
        });

        try {
          const result = await analyzeImageFile(file, item.folder, activeSettings);
          let sha: string | undefined = item.contentHash;
          if (!sha && (sizeCounts.get(item.size) || 0) >= 2 && capabilities.hasSubtleCrypto) {
            sha = await computeSha256Hex(file);
          }

          const updated: ImageRecord = {
            ...item,
            width: result.width,
            height: result.height,
            dHash: result.dHash,
            layoutSig: result.layoutSig,
            contentHash: sha,
            signals: result.signals,
            processingState: 'analyzed',
            analyzedAt: Date.now(),
            classifierVersion: CLASSIFIER_VERSION,
          };
          workingMap.set(updated.id, updated);
          batchToSave.push(updated);
        } catch (err) {
          errors++;
          const failedRec: ImageRecord = {
            ...item,
            processingState: 'error',
            analyzedAt: Date.now(),
            signals: {
              exif: { hasExif: false, isCameraOriginal: false, isScreenshotSoftware: false },
              text: {
                estimatedLines: 0,
                estimatedBlocks: 0,
                estimatedWordDensity: 0,
                estimatedWords: 0,
                coverageRatio: 0,
                alignmentScore: 0,
                contrastBimodality: 0,
                incidentalTextLikely: false,
                hasTableGrid: false,
                hasFormStructure: false,
                hasDocumentStructure: false,
                matchedWorkKeywords: [],
                matchedImportantKeywords: [],
              },
              visual: {
                uniformBackgroundRatio: 0,
                colorEntropy: 0,
                naturalSceneScore: 0,
                skinRatio: 0,
                largestSkinBlobRatio: 0,
                detectedFacesCount: 0,
                faceMaxAreaRatio: 0,
                hasOnlySmallAvatar: false,
                hasEmbeddedPhoto: false,
                hasMessagingUI: false,
                hasScreenshotBars: false,
                hasPhoneAspectRatio: false,
                hasQrCode: false,
                petLikelihood: 0,
                isScreenshotByNameOrFolder: false,
                hasFilenameHints: false,
              },
              detectorsUsed: [],
              failed: true,
              errorMessage: err instanceof Error ? err.message : 'Archivo ilegible',
            },
          };
          workingMap.set(failedRec.id, failedRec);
          batchToSave.push(failedRec);
        }

        processed++;
        if (batchToSave.length >= 12) {
          const partial = reclassifyAll(Array.from(workingMap.values()), activeSettings, activeFolders);
          setRecords(partial);
          await saveImageRecordsBatch(batchToSave.splice(0, batchToSave.length));
        }

        // Ceder turno al hilo principal para mantener UI fluida
        await new Promise((r) => setTimeout(r, 0));
      }

      // Fase 3: Clasificación final, duplicados exactos y agrupación visual
      setScanProgress((prev) => ({
        ...prev,
        phase: 3,
        phaseLabel: 'Clasificación, duplicados exactos y similitud visual',
        processed,
        errors,
      }));

      const finalRecords = reclassifyAll(Array.from(workingMap.values()), activeSettings, activeFolders);
      setRecords(finalRecords);
      if (batchToSave.length > 0) {
        await saveImageRecordsBatch(batchToSave);
      }
      await saveImageRecordsBatch(finalRecords);

      const durationMs = Date.now() - startedAt;
      const nextSettings: AppSettings = {
        ...activeSettings,
        lastScanAt: Date.now(),
        lastScanDurationMs: durationMs,
      };
      setSettings(nextSettings);
      await saveSettings(nextSettings);

      setScanProgress(INITIAL_SCAN);
      showToast(
        scanCancelledRef.current
          ? `Análisis cancelado. Se guardaron ${processed} imágenes procesadas.`
          : `Análisis completado: ${processed} imágenes evaluadas en local${errors > 0 ? ` (${errors} omitidas por seguridad)` : ''}.`
      );
    },
    [capabilities.hasSubtleCrypto, showToast]
  );

  // Ingest real files picked from folder/file picker or drag-and-drop
  const ingestPickedFiles = useCallback(
    async (picked: RawPickedFile[]) => {
      const valid = picked.filter(
        ({ file }) => file.type.startsWith('image/') || IMAGE_EXT_REGEX.test(file.name)
      );
      if (valid.length === 0) {
        showToast('No se encontraron archivos de imagen compatibles en la selección.');
        return;
      }

      const existingById = new Map<string, ImageRecord>();
      for (const r of records) existingById.set(r.id, r);

      const nextRecords = [...records];
      let addedCount = 0;

      for (const { file, folder } of valid) {
        const id = makeRecordId(folder, file);
        fileMapRef.current.set(id, file);
        let objUrl = objectUrlsRef.current.get(id);
        if (!objUrl) {
          objUrl = URL.createObjectURL(file);
          objectUrlsRef.current.set(id, objUrl);
        }

        const existing = existingById.get(id);
        if (existing) {
          const idx = nextRecords.findIndex((r) => r.id === id);
          if (idx >= 0) {
            nextRecords[idx] = { ...nextRecords[idx], objectUrl: objUrl, inTrash: false };
          }
        } else {
          const rec: ImageRecord = {
            id,
            mediaKey: `${folder}/${file.name}`,
            name: file.name,
            folder,
            size: file.size,
            mimeType: file.type || 'image/*',
            width: 0,
            height: 0,
            createdAt: file.lastModified || Date.now(),
            lastModified: file.lastModified || Date.now(),
            score: 0,
            rawScore: 0,
            contributions: [],
            category: 'review',
            contentTag: 'Pendiente',
            explanation: 'Pendiente de análisis local.',
            isProtected: false,
            protectionReasons: [],
            manualProtected: false,
            isFavorite: false,
            reviewStatus: 'pending',
            classifierVersion: CLASSIFIER_VERSION,
            processingState: 'pending',
            selected: false,
            objectUrl: objUrl,
          };
          nextRecords.push(rec);
          addedCount++;
        }
      }

      setRecords(nextRecords);
      showToast(
        addedCount > 0
          ? `${addedCount} imágenes nuevas añadidas. Iniciando análisis local…`
          : `Carpeta actualizada (${valid.length} imágenes disponibles).`
      );

      await runAnalysisPipeline(nextRecords, true, settings, folderConfigMap);
    },
    [records, settings, folderConfigMap, runAnalysisPipeline, showToast]
  );

  const handlePickFilesList = useCallback(
    (fileList: FileList | File[]) => {
      const arr = Array.from(fileList).map((file) => ({
        file,
        folder: deriveFolderFromFile(file),
      }));
      void ingestPickedFiles(arr);
    },
    [ingestPickedFiles]
  );

  const scanDirectoryHandleRecursive = useCallback(
    async (rootHandle: FileSystemDirectoryHandle) => {
      const collected: RawPickedFile[] = [];

      const walk = async (dir: FileSystemDirectoryHandle, pathPrefix: string) => {
        for await (const [, entry] of (
          dir as FileSystemDirectoryHandle & {
            entries: () => AsyncIterable<[string, FileSystemHandle]>;
          }
        ).entries()) {
          if (entry.kind === 'file') {
            try {
              const f = await (entry as FileSystemFileHandle).getFile();
              if (f.type.startsWith('image/') || IMAGE_EXT_REGEX.test(f.name)) {
                collected.push({ file: f, folder: pathPrefix });
              }
            } catch {
              // Ignorar archivos inaccesibles
            }
          } else if (entry.kind === 'directory') {
            await walk(entry as FileSystemDirectoryHandle, `${pathPrefix}/${entry.name}`);
          }
        }
      };

      await walk(rootHandle, rootHandle.name);
      setSavedRootHandle(rootHandle);
      void saveRootDirHandle(rootHandle);
      setSettings((prev) => {
        const next = { ...prev, rootFolderName: rootHandle.name };
        void saveSettings(next);
        return next;
      });
      await ingestPickedFiles(collected);
    },
    [ingestPickedFiles]
  );

  const handlePickFolderNative = useCallback(async () => {
    try {
      const w = window as unknown as {
        showDirectoryPicker: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>;
      };
      const rootHandle = await w.showDirectoryPicker({ mode: 'read' });
      await scanDirectoryHandleRecursive(rootHandle);
    } catch (err) {
      if ((err as DOMException)?.name !== 'AbortError') {
        showToast('No se pudo abrir la carpeta raíz. Puedes usar el selector de imágenes.');
      }
    }
  }, [scanDirectoryHandleRecursive, showToast]);

  const handleRescanSavedRoot = useCallback(async () => {
    if (!savedRootHandle) {
      await handlePickFolderNative();
      return;
    }
    try {
      const handleWithPerm = savedRootHandle as FileSystemDirectoryHandle & {
        queryPermission?: (opts: { mode: string }) => Promise<PermissionState>;
        requestPermission?: (opts: { mode: string }) => Promise<PermissionState>;
      };
      let perm: PermissionState = 'granted';
      if (handleWithPerm.queryPermission) {
        perm = await handleWithPerm.queryPermission({ mode: 'read' });
      }
      if (perm !== 'granted' && handleWithPerm.requestPermission) {
        perm = await handleWithPerm.requestPermission({ mode: 'read' });
      }
      if (perm !== 'granted') {
        showToast('Permiso denegado. Selecciona la carpeta raíz para volver a buscar.');
        return;
      }
      await scanDirectoryHandleRecursive(savedRootHandle);
    } catch {
      showToast('No se pudo reescanear la carpeta guardada. Elige la carpeta raíz de nuevo.');
    }
  }, [savedRootHandle, handlePickFolderNative, scanDirectoryHandleRecursive, showToast]);

  // Settings update + instant local reclassification
  const handleUpdateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      setSettings((prev) => {
        const next: AppSettings = { ...prev, ...patch };
        void saveSettings(next);
        setRecords((curr) => {
          const re = reclassifyAll(curr, next, folderConfigMap);
          void saveImageRecordsBatch(re);
          return re;
        });
        return next;
      });
    },
    [folderConfigMap]
  );

  const handleUpdateFolderConfig = useCallback(
    (
      folderName: string,
      patch: { included?: boolean; protectionLevel?: FolderProtectionLevel }
    ) => {
      setFolderConfigMap((prev) => {
        const next = new Map(prev);
        const current = resolveFolderConfig(folderName, prev);
        const updated: FolderConfig = {
          ...current,
          ...patch,
          userConfigured: true,
        };
        next.set(folderName, updated);
        void saveFolderConfigs(Array.from(next.values()));
        setRecords((curr) => {
          const re = reclassifyAll(curr, settings, next);
          void saveImageRecordsBatch(re);
          return re;
        });
        return next;
      });
    },
    [settings]
  );

  // Selection handlers (ALWAYS respect protections!)
  const handleToggleSelect = useCallback((id: string, forceValue?: boolean) => {
    setRecords((prev) =>
      prev.map((r) => {
        if (r.id !== id || r.isProtected || r.inTrash) return r;
        const nextSel = forceValue !== undefined ? forceValue : !r.selected;
        return { ...r, selected: nextSel };
      })
    );
  }, []);

  const handleBulkSelectAll = useCallback((visibleIds: string[]) => {
    const idSet = new Set(visibleIds);
    setRecords((prev) =>
      prev.map((r) => (idSet.has(r.id) && !r.isProtected && !r.inTrash ? { ...r, selected: true } : r))
    );
  }, []);

  const handleBulkDeselectAll = useCallback((visibleIds: string[]) => {
    const idSet = new Set(visibleIds);
    setRecords((prev) => (prev.map((r) => (idSet.has(r.id) ? { ...r, selected: false } : r))));
  }, []);

  const handleBulkInvertSelection = useCallback((visibleIds: string[]) => {
    const idSet = new Set(visibleIds);
    setRecords((prev) =>
      prev.map((r) =>
        idSet.has(r.id) && !r.isProtected && !r.inTrash ? { ...r, selected: !r.selected } : r
      )
    );
  }, []);

  const handlePreselectCandidates = useCallback(() => {
    let count = 0;
    setRecords((prev) =>
      prev.map((r) => {
        if (r.inTrash) return r;
        const shouldSel = r.category === 'candidate' && !r.isProtected;
        if (shouldSel) count++;
        return { ...r, selected: shouldSel };
      })
    );
    showToast(
      count > 0
        ? `${count} candidatas preseleccionadas (protegidas y dudosas excluidas).`
        : 'No hay candidatas de alta confianza para preseleccionar.'
    );
  }, [showToast]);

  const recordEvalEvent = useCallback(
    (delta: Partial<EvaluationStats>) => {
      setEvalStats((prev) => {
        const next: EvaluationStats = {
          totalReviewed: prev.totalReviewed + (delta.totalReviewed || 0),
          confirmedWorkCandidates:
            prev.confirmedWorkCandidates + (delta.confirmedWorkCandidates || 0),
          falsePositivesProtected:
            prev.falsePositivesProtected + (delta.falsePositivesProtected || 0),
          manuallyProtected: prev.manuallyProtected + (delta.manuallyProtected || 0),
          keptManually: prev.keptManually + (delta.keptManually || 0),
          markedManually: prev.markedManually + (delta.markedManually || 0),
        };
        void saveEvaluationStats(next);
        return next;
      });
    },
    []
  );

  const pushHistory = useCallback((entry: DecisionHistoryEntry) => {
    setHistory((prev) => [...prev.slice(-24), entry]);
  }, []);

  const handleProtectSelected = useCallback(() => {
    let protectedCount = 0;
    let fpCount = 0;
    setRecords((prev) => {
      const updated = prev.map((r) => {
        if (!r.selected || r.inTrash) return r;
        protectedCount++;
        if (r.category === 'candidate') fpCount++;
        return {
          ...r,
          manualProtected: true,
          isProtected: true,
          selected: false,
          reviewStatus: 'kept' as const,
        };
      });
      const re = reclassifyAll(updated, settings, folderConfigMap);
      void saveImageRecordsBatch(re);
      return re;
    });
    if (protectedCount > 0) {
      recordEvalEvent({
        totalReviewed: protectedCount,
        manuallyProtected: protectedCount,
        falsePositivesProtected: fpCount,
      });
      handleUpdateSettings({ learningCount: settings.learningCount + protectedCount });
      showToast(`${protectedCount} imágenes protegidas manualmente.`);
    }
  }, [settings, folderConfigMap, recordEvalEvent, handleUpdateSettings, showToast]);

  const handleToggleProtectOne = useCallback(
    (id: string) => {
      const target = records.find((r) => r.id === id);
      if (!target) return;
      pushHistory({
        imageId: target.id,
        imageName: target.name,
        prevManualProtected: target.manualProtected,
        prevReviewStatus: target.reviewStatus,
        prevSelected: target.selected,
        prevFavorite: target.isFavorite,
        action: target.manualProtected ? 'unprotect' : 'protect',
        timestamp: Date.now(),
      });

      const willProtect = !target.manualProtected;
      setRecords((prev) => {
        const mapped = prev.map((r) =>
          r.id === id
            ? {
                ...r,
                manualProtected: willProtect,
                selected: willProtect ? false : r.selected,
              }
            : r
        );
        const re = reclassifyAll(mapped, settings, folderConfigMap);
        void saveImageRecordsBatch(re);
        return re;
      });

      if (willProtect) {
        recordEvalEvent({
          totalReviewed: 1,
          manuallyProtected: 1,
          falsePositivesProtected: target.category === 'candidate' ? 1 : 0,
        });
        showToast(`Protección manual activada para ${target.name}.`);
      } else {
        showToast(`Protección manual retirada de ${target.name}.`);
      }
    },
    [records, settings, folderConfigMap, pushHistory, recordEvalEvent, showToast]
  );

  const handleKeepOne = useCallback(
    (id: string) => {
      const target = records.find((r) => r.id === id);
      if (!target) return;
      pushHistory({
        imageId: target.id,
        imageName: target.name,
        prevManualProtected: target.manualProtected,
        prevReviewStatus: target.reviewStatus,
        prevSelected: target.selected,
        prevFavorite: target.isFavorite,
        action: 'keep',
        timestamp: Date.now(),
      });
      setRecords((prev) => {
        const mapped = prev.map((r) =>
          r.id === id ? { ...r, reviewStatus: 'kept' as const, selected: false } : r
        );
        const re = reclassifyAll(mapped, settings, folderConfigMap);
        void saveImageRecordsBatch(re);
        return re;
      });
      recordEvalEvent({
        totalReviewed: 1,
        keptManually: 1,
        falsePositivesProtected: target.category === 'candidate' ? 1 : 0,
      });
      showToast(`Conservada: ${target.name}.`);
    },
    [records, settings, folderConfigMap, pushHistory, recordEvalEvent, showToast]
  );

  const handleToggleFavorite = useCallback(
    (id: string) => {
      setRecords((prev) => {
        const mapped = prev.map((r) =>
          r.id === id ? { ...r, isFavorite: !r.isFavorite, selected: false } : r
        );
        const re = reclassifyAll(mapped, settings, folderConfigMap);
        void saveImageRecordsBatch(re);
        return re;
      });
    },
    [settings, folderConfigMap]
  );

  const handleUndo = useCallback(() => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory((prev) => prev.slice(0, -1));
    setRecords((prev) => {
      const mapped = prev.map((r) =>
        r.id === last.imageId
          ? {
              ...r,
              manualProtected: last.prevManualProtected,
              reviewStatus: last.prevReviewStatus,
              selected: last.prevSelected,
              isFavorite: last.prevFavorite,
            }
          : r
      );
      const re = reclassifyAll(mapped, settings, folderConfigMap);
      void saveImageRecordsBatch(re);
      return re;
    });
    showToast(`Se deshizo la última acción sobre ${last.imageName}.`);
  }, [history, settings, folderConfigMap, showToast]);

  // "Buscar imágenes similares a esta" (§9)
  const similarResults = useMemo(() => {
    if (!similarRefId) return { ref: null as ImageRecord | null, scores: new Map<string, number>() };
    const ref = records.find((r) => r.id === similarRefId) || null;
    if (!ref) return { ref: null, scores: new Map<string, number>() };
    const matches = findSimilarToReference(ref, records);
    const scores = new Map<string, number>();
    for (const m of matches) scores.set(m.record.id, m.similarityScore);
    return { ref, scores };
  }, [similarRefId, records]);

  const handleFindSimilar = useCallback(
    (record: ImageRecord) => {
      if (!record.dHash) {
        showToast('Analiza primero la imagen para calcular su similitud visual.');
        return;
      }
      setSimilarRefId(record.id);
      setReviewFilter('similar_ref');
      setViewerId(null);
      setActiveTab('review');
    },
    [showToast]
  );

  // Final pre-trash safety validation (§11.5)
  const handleConfirmTrash = useCallback(async () => {
    const activeByGroup = new Map<string, ImageRecord[]>();
    for (const r of records) {
      if (r.inTrash || !r.duplicateGroupId) continue;
      const list = activeByGroup.get(r.duplicateGroupId) ?? [];
      list.push(r);
      activeByGroup.set(r.duplicateGroupId, list);
    }

    const toTrash: ImageRecord[] = [];
    const skippedForSafety: string[] = [];

    for (const r of records) {
      if (r.inTrash || !r.selected) continue;
      // 1. Nunca eliminar protegidas
      if (r.isProtected || r.manualProtected || r.isFavorite) {
        skippedForSafety.push(r.name);
        continue;
      }
      // 2. Garantizar que no se eliminan todas las copias de un duplicado exacto
      if (r.duplicateGroupId) {
        const group = activeByGroup.get(r.duplicateGroupId) || [];
        const remaining = group.filter(
          (g) => !g.selected && !g.inTrash && g.id !== r.id
        );
        if (remaining.length === 0) {
          skippedForSafety.push(r.name);
          continue;
        }
      }
      toTrash.push(r);
    }

    if (toTrash.length === 0) {
      setShowConfirmTrash(false);
      showToast('No se movió ninguna imagen: todas estaban protegidas o eran la única copia disponible.');
      return;
    }

    const trashIds = new Set(toTrash.map((r) => r.id));
    const now = Date.now();
    const newTrashEntries: TrashRecord[] = toTrash.map((r) => ({
      id: `tr_${now}_${Math.random().toString(36).slice(2, 8)}`,
      imageId: r.id,
      name: r.name,
      folder: r.folder,
      size: r.size,
      category: r.category,
      score: r.score,
      explanation: r.explanation,
      contentTag: r.contentTag,
      trashedAt: now,
      simulated: settings.simulationMode,
      hadDuplicateGroup: Boolean(r.duplicateGroupId),
    }));

    const nextTrash = [...newTrashEntries, ...trashRecords];
    setTrashRecords(nextTrash);
    await saveTrashRecords(nextTrash);

    const updated = records.map((r) =>
      trashIds.has(r.id)
        ? {
            ...r,
            inTrash: true,
            trashSimulated: settings.simulationMode,
            selected: false,
            reviewStatus: 'trashed' as const,
          }
        : r
    );
    const reclassified = reclassifyAll(updated, settings, folderConfigMap);
    setRecords(reclassified);
    await saveImageRecordsBatch(reclassified);

    const confirmedCandidates = toTrash.filter((r) => r.category === 'candidate').length;
    recordEvalEvent({
      totalReviewed: toTrash.length,
      confirmedWorkCandidates: confirmedCandidates,
      markedManually: toTrash.length,
    });

    setShowConfirmTrash(false);
    showToast(
      settings.simulationMode
        ? `${toTrash.length} imágenes enviadas a la papelera de simulación.${skippedForSafety.length ? ` ${skippedForSafety.length} excluidas por seguridad.` : ''}`
        : `${toTrash.length} imágenes movidas a la papelera recuperable.${skippedForSafety.length ? ` ${skippedForSafety.length} excluidas por seguridad.` : ''}`
    );
  }, [records, trashRecords, settings, folderConfigMap, recordEvalEvent, showToast]);

  const handleRestoreOne = useCallback(
    async (imageId: string) => {
      const nextTrash = trashRecords.filter((t) => t.imageId !== imageId);
      setTrashRecords(nextTrash);
      await saveTrashRecords(nextTrash);
      setRecords((prev) => {
        const mapped = prev.map((r) =>
          r.id === imageId
            ? { ...r, inTrash: false, trashSimulated: undefined, reviewStatus: 'kept' as const }
            : r
        );
        const re = reclassifyAll(mapped, settings, folderConfigMap);
        void saveImageRecordsBatch(re);
        return re;
      });
      showToast('Imagen restaurada desde la papelera.');
    },
    [trashRecords, settings, folderConfigMap, showToast]
  );

  const handleRestoreAll = useCallback(async () => {
    const ids = new Set(trashRecords.map((t) => t.imageId));
    setTrashRecords([]);
    await saveTrashRecords([]);
    setRecords((prev) => {
      const mapped = prev.map((r) =>
        ids.has(r.id) ? { ...r, inTrash: false, trashSimulated: undefined, reviewStatus: 'pending' as const } : r
      );
      const re = reclassifyAll(mapped, settings, folderConfigMap);
      void saveImageRecordsBatch(re);
      return re;
    });
    setShowTrashDrawer(false);
    showToast('Se restauraron todos los elementos de la papelera.');
  }, [trashRecords, settings, folderConfigMap, showToast]);

  const handleClearAnalysisData = useCallback(
    async (keepManualProtections: boolean) => {
      await clearAnalysisDataOnly(keepManualProtections);
      if (keepManualProtections) {
        const remaining = await loadAllImageRecords();
        setRecords(remaining.map((r) => ({ ...r, objectUrl: objectUrlsRef.current.get(r.id) })));
        setTrashRecords([]);
        showToast('Datos de análisis borrados. Se conservaron tus protecciones manuales.');
      } else {
        for (const url of objectUrlsRef.current.values()) URL.revokeObjectURL(url);
        objectUrlsRef.current.clear();
        fileMapRef.current.clear();
        void clearRootDirHandle();
        setSavedRootHandle(null);
        setActiveFolder('__all__');
        setGuidedQueueMode(false);
        setRecords([]);
        setFolderConfigMap(new Map());
        setTrashRecords([]);
        setSettings(DEFAULT_SETTINGS);
        setEvalStats({
          totalReviewed: 0,
          confirmedWorkCandidates: 0,
          falsePositivesProtected: 0,
          manuallyProtected: 0,
          keptManually: 0,
          markedManually: 0,
        });
        showToast('Todos los datos locales de la aplicación se han restablecido.');
      }
    },
    [showToast]
  );

  const handleResetLearning = useCallback(() => {
    handleUpdateSettings({ learningCount: 0 });
    setEvalStats({
      totalReviewed: 0,
      confirmedWorkCandidates: 0,
      falsePositivesProtected: 0,
      manuallyProtected: 0,
      keptManually: 0,
      markedManually: 0,
    });
    void saveEvaluationStats({
      totalReviewed: 0,
      confirmedWorkCandidates: 0,
      falsePositivesProtected: 0,
      manuallyProtected: 0,
      keptManually: 0,
      markedManually: 0,
    });
    showToast('Aprendizaje y métricas locales restablecidos.');
  }, [handleUpdateSettings, showToast]);

  // Guided folder-by-folder queue handlers (largest image count first)
  const updateFolderQueueAndAdvance = useCallback(
    (
      folderName: string,
      status: 'reviewed' | 'skipped' | 'excluded',
      advanceIfGuided: boolean
    ) => {
      const nextMap = new Map(folderConfigMap);
      const current = resolveFolderConfig(folderName, nextMap);
      const updated: FolderConfig =
        status === 'excluded'
          ? {
              ...current,
              included: false,
              protectionLevel: 'excluded',
              queueStatus: 'skipped',
              userConfigured: true,
            }
          : {
              ...current,
              queueStatus: status,
              userConfigured: true,
            };
      nextMap.set(folderName, updated);
      setFolderConfigMap(nextMap);
      void saveFolderConfigs(Array.from(nextMap.values()));

      setRecords((curr) => {
        const re = reclassifyAll(curr, settings, nextMap);
        void saveImageRecordsBatch(re);
        return re;
      });

      const nextPending = folderSummaries.find(
        (f) =>
          f.name !== folderName &&
          (nextMap.get(f.name)?.included ?? f.included) &&
          (nextMap.get(f.name)?.queueStatus ?? f.queueStatus) === 'pending'
      );

      if (advanceIfGuided && guidedQueueMode) {
        if (nextPending) {
          setActiveFolder(nextPending.name);
          setReviewFilter('all');
          showToast(
            status === 'excluded'
              ? `Carpeta protegida. Siguiente: ${nextPending.name} (${nextPending.count} imágenes).`
              : status === 'reviewed'
                ? `Carpeta revisada. Siguiente: ${nextPending.name} (${nextPending.count} imágenes).`
                : `Carpeta omitida. Siguiente: ${nextPending.name} (${nextPending.count} imágenes).`
          );
        } else {
          setGuidedQueueMode(false);
          setActiveFolder('__all__');
          showToast('Has terminado todas las carpetas pendientes de la cola.');
        }
      } else {
        showToast(
          status === 'excluded'
            ? `Carpeta «${folderName}» protegida y excluida.`
            : status === 'reviewed'
              ? `Carpeta «${folderName}» marcada como revisada.`
              : `Carpeta «${folderName}» omitida.`
        );
      }
    },
    [folderConfigMap, folderSummaries, guidedQueueMode, settings, showToast]
  );

  const handleOpenFolderQueue = useCallback(
    (folderName: string, openOneByOne = false) => {
      setActiveFolder(folderName);
      setGuidedQueueMode(true);
      setReviewFilter('all');
      setActiveTab('review');
      if (openOneByOne) {
        const scoped = records
          .filter((r) => !r.inTrash && r.folder === folderName)
          .sort((a, b) => b.score - a.score);
        if (scoped.length > 0) {
          setViewerScopeIds(scoped.map((r) => r.id));
          setViewerId(scoped[0].id);
        } else {
          showToast('Esta carpeta no tiene imágenes activas para revisar.');
        }
      }
    },
    [records, showToast]
  );

  const handleResetFolderQueue = useCallback(() => {
    const nextMap = new Map(folderConfigMap);
    for (const f of folderSummaries) {
      const cfg = resolveFolderConfig(f.name, nextMap);
      nextMap.set(f.name, { ...cfg, queueStatus: 'pending' });
    }
    setFolderConfigMap(nextMap);
    void saveFolderConfigs(Array.from(nextMap.values()));
    showToast('Cola de carpetas reiniciada de más a menos imágenes.');
  }, [folderConfigMap, folderSummaries, showToast]);

  // Derived viewer navigation list (scoped to active folder/view when opened from review)
  const activeRecords = useMemo(() => records.filter((r) => !r.inTrash), [records]);
  const selectedRecords = useMemo(
    () => activeRecords.filter((r) => r.selected && !r.isProtected),
    [activeRecords]
  );
  const candidateCount = useMemo(
    () => activeRecords.filter((r) => r.category === 'candidate' && !r.isProtected).length,
    [activeRecords]
  );
  const protectedCount = useMemo(
    () => activeRecords.filter((r) => r.isProtected).length,
    [activeRecords]
  );

  const viewerList = useMemo(() => {
    if (!viewerScopeIds) return activeRecords;
    const byId = new Map(activeRecords.map((r) => [r.id, r]));
    return viewerScopeIds.map((id) => byId.get(id)).filter((x): x is ImageRecord => Boolean(x));
  }, [activeRecords, viewerScopeIds]);

  const viewerIndex = useMemo(
    () => (viewerId ? viewerList.findIndex((r) => r.id === viewerId) : -1),
    [viewerId, viewerList]
  );
  const viewerRecord = viewerIndex >= 0 ? viewerList[viewerIndex] : null;

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        candidateCount={candidateCount}
        protectedCount={protectedCount}
        trashCount={trashRecords.length}
        simulationMode={settings.simulationMode}
        onOpenTrash={() => setShowTrashDrawer(true)}
      >
        {activeTab === 'home' && (
          <HomeView
            records={records}
            folders={folderSummaries}
            settings={settings}
            scanProgress={scanProgress}
            evalStats={evalStats}
            hasFileSystemAccess={capabilities.hasFileSystemAccess}
            hasSavedRootHandle={Boolean(savedRootHandle)}
            onPickFolder={() => void handlePickFolderNative()}
            onRescanSavedRoot={() => void handleRescanSavedRoot()}
            onPickFiles={handlePickFilesList}
            onAnalyzeAll={() => void runAnalysisPipeline(records, false, settings, folderConfigMap)}
            onAnalyzeNewOnly={() => void runAnalysisPipeline(records, true, settings, folderConfigMap)}
            onPauseScan={() => {
              scanPausedRef.current = true;
              setScanProgress((p) => ({ ...p, paused: true }));
            }}
            onResumeScan={() => {
              scanPausedRef.current = false;
              setScanProgress((p) => ({ ...p, paused: false }));
            }}
            onCancelScan={() => {
              scanCancelledRef.current = true;
              scanPausedRef.current = false;
            }}
            onStartCleanup={() => {
              handlePreselectCandidates();
              setActiveFolder('__all__');
              setGuidedQueueMode(false);
              setReviewFilter('candidate');
              setActiveTab('review');
            }}
            onOpenFolderQueue={handleOpenFolderQueue}
            onSkipFolder={(name) => updateFolderQueueAndAdvance(name, 'skipped', false)}
            onProtectFolder={(name) => updateFolderQueueAndAdvance(name, 'excluded', false)}
            onMarkFolderReviewed={(name) => updateFolderQueueAndAdvance(name, 'reviewed', false)}
            onResetFolderQueue={handleResetFolderQueue}
            onNavigateTab={(tab, filter) => {
              if (filter) setReviewFilter(filter);
              setActiveTab(tab);
            }}
            onToggleSimulation={(enabled) => handleUpdateSettings({ simulationMode: enabled })}
          />
        )}

        {activeTab === 'review' && (
          <ReviewView
            records={records}
            folders={folderSummaries}
            activeFolder={activeFolder}
            onChangeActiveFolder={(f) => {
              setActiveFolder(f);
              if (f === '__all__') setGuidedQueueMode(false);
            }}
            guidedQueueMode={guidedQueueMode}
            onExitGuidedQueue={() => {
              setGuidedQueueMode(false);
              setActiveFolder('__all__');
            }}
            onMarkFolderReviewed={(name) => updateFolderQueueAndAdvance(name, 'reviewed', true)}
            onSkipFolder={(name) => updateFolderQueueAndAdvance(name, 'skipped', true)}
            onProtectFolder={(name) => updateFolderQueueAndAdvance(name, 'excluded', true)}
            filter={reviewFilter}
            onChangeFilter={setReviewFilter}
            columns={settings.gridColumns}
            onChangeColumns={(cols) => handleUpdateSettings({ gridColumns: cols })}
            similarReference={similarResults.ref}
            similarScores={similarResults.scores}
            onClearSimilarRef={() => {
              setSimilarRefId(null);
              setReviewFilter('all');
            }}
            onToggleSelect={handleToggleSelect}
            onBulkSelectAll={handleBulkSelectAll}
            onBulkDeselectAll={handleBulkDeselectAll}
            onBulkInvertSelection={handleBulkInvertSelection}
            onPreselectCandidates={handlePreselectCandidates}
            onProtectSelected={handleProtectSelected}
            onToggleProtectOne={handleToggleProtectOne}
            onOpenViewer={(rec, scopedList) => {
              setViewerScopeIds(scopedList ? scopedList.map((x) => x.id) : null);
              setViewerId(rec.id);
            }}
            onFindSimilar={handleFindSimilar}
            onOpenConfirmTrash={() => setShowConfirmTrash(true)}
            simulationMode={settings.simulationMode}
          />
        )}

        {activeTab === 'protected' && (
          <ProtectedView
            records={records}
            onOpenViewer={(rec) => {
              setViewerScopeIds(activeRecords.filter((r) => r.isProtected).map((r) => r.id));
              setViewerId(rec.id);
            }}
            onRemoveManualProtection={handleToggleProtectOne}
            onToggleFavorite={handleToggleFavorite}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            settings={settings}
            folders={folderSummaries}
            capabilities={capabilities}
            onUpdateSettings={handleUpdateSettings}
            onUpdateFolderConfig={handleUpdateFolderConfig}
            onResetLearning={handleResetLearning}
            onClearAnalysisData={(keep) => void handleClearAnalysisData(keep)}
          />
        )}
      </AppShell>

      {viewerRecord && (
        <ImageViewerModal
          record={viewerRecord}
          index={viewerIndex}
          total={viewerList.length}
          canUndo={history.length > 0}
          sensitivityThreshold={SENSITIVITY_CONFIG[settings.sensitivity].threshold}
          onClose={() => {
            setViewerId(null);
            setViewerScopeIds(null);
          }}
          onPrev={() =>
            setViewerId(
              viewerList[(viewerIndex - 1 + viewerList.length) % viewerList.length].id
            )
          }
          onNext={() =>
            setViewerId(viewerList[(viewerIndex + 1) % viewerList.length].id)
          }
          onKeep={handleKeepOne}
          onProtect={handleToggleProtectOne}
          onMarkDelete={(id) => handleToggleSelect(id)}
          onFindSimilar={handleFindSimilar}
          onUndo={handleUndo}
        />
      )}

      {showConfirmTrash && (
        <ConfirmTrashModal
          selectedRecords={selectedRecords}
          protectedExcludedCount={protectedCount}
          simulationMode={settings.simulationMode}
          onCancel={() => setShowConfirmTrash(false)}
          onConfirm={() => void handleConfirmTrash()}
        />
      )}

      {showTrashDrawer && (
        <TrashDrawer
          items={trashRecords}
          onClose={() => setShowTrashDrawer(false)}
          onRestoreOne={(id) => void handleRestoreOne(id)}
          onRestoreAll={() => void handleRestoreAll()}
        />
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 lg:bottom-6 left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] sm:max-w-md rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-2.5 text-xs sm:text-sm font-medium shadow-lg text-center"
        >
          {toast}
        </div>
      )}
    </>
  );
}

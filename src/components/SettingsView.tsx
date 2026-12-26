import { useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  Clock,
  FolderCog,
  KeyRound,
  Moon,
  RotateCcw,
  Scale,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  AppSettings,
  DeviceCapabilities,
  FolderProtectionLevel,
  FolderSummary,
  ScoreWeights,
  SensitivityMode,
  ThemeMode,
} from '../types';
import {
  DEFAULT_SCORE_WEIGHTS,
  FOLDER_LEVEL_LABELS,
  SENSITIVITY_CONFIG,
  TEMPORAL_OPTIONS,
  WEIGHT_LABELS,
} from '../constants';
import { formatBytes } from '../lib/format';
import { PWAInstallButton } from './PWAInstallButton';
import { FolderTypeIcon } from './VisualWidgets';

interface SettingsViewProps {
  settings: AppSettings;
  folders: FolderSummary[];
  capabilities: DeviceCapabilities;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onUpdateFolderConfig: (
    folderName: string,
    patch: { included?: boolean; protectionLevel?: FolderProtectionLevel }
  ) => void;
  onResetLearning: () => void;
  onClearAnalysisData: (keepManualProtections: boolean) => void;
}

export function SettingsView({
  settings,
  folders,
  capabilities,
  onUpdateSettings,
  onUpdateFolderConfig,
  onResetLearning,
  onClearAnalysisData,
}: SettingsViewProps) {
  const [customDaysInput, setCustomDaysInput] = useState(
    String(settings.temporalProtectionDays || 45)
  );
  const [workKwInput, setWorkKwInput] = useState(settings.workKeywords.join(', '));
  const [importantKwInput, setImportantKwInput] = useState(
    settings.importantKeywords.join(', ')
  );
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const isPresetDays = TEMPORAL_OPTIONS.some((o) => o.days === settings.temporalProtectionDays);

  const handleSaveKeywords = () => {
    const parse = (s: string) =>
      Array.from(
        new Set(
          s
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean)
        )
      );
    onUpdateSettings({
      workKeywords: parse(workKwInput),
      importantKeywords: parse(importantKwInput),
    });
  };

  const handleWeightChange = (key: keyof ScoreWeights, val: number) => {
    onUpdateSettings({
      weights: {
        ...settings.weights,
        [key]: val,
      },
    });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center gap-3.5">
        <span className="w-11 h-11 rounded-2xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 inline-flex items-center justify-center shrink-0">
          <SlidersHorizontal className="w-5 h-5" />
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Ajustes y seguridad
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            Todos los cambios se aplican en local al instante sin volver a leer tus fotos.
          </p>
        </div>
      </div>

      {/* Sensibilidad (§12) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-5 space-y-4">
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-xl bg-teal-100 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 inline-flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Nivel de sensibilidad
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ningún nivel desactiva las protecciones manuales ni ejecuta borrado automático.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {([
            { mode: 'conservative', icon: Shield, tone: 'bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300' },
            { mode: 'balanced', icon: Scale, tone: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300' },
            { mode: 'aggressive', icon: Zap, tone: 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300' },
          ] as Array<{ mode: SensitivityMode; icon: typeof Shield; tone: string }>).map(({ mode, icon: ModeIcon, tone }) => {
            const info = SENSITIVITY_CONFIG[mode];
            const active = settings.sensitivity === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateSettings({ sensitivity: mode })}
                className={`text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                  active
                    ? 'border-teal-700 bg-teal-50/70 dark:border-teal-400 dark:bg-teal-950/40'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`w-8 h-8 rounded-lg inline-flex items-center justify-center ${tone}`}>
                    <ModeIcon className="w-4 h-4" />
                  </span>
                  <span className="text-xs font-mono tabular-nums font-semibold text-teal-800 dark:text-teal-300">
                    ≥ {info.threshold}
                  </span>
                </div>
                <p className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {info.label}
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {info.description}
                </p>
              </button>
            );
          })}
        </div>

        {SENSITIVITY_CONFIG[settings.sensitivity].warning && (
          <p className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{SENSITIVITY_CONFIG[settings.sensitivity].warning}</span>
          </p>
        )}
      </section>

      {/* Protección temporal (§11.1) y Modo simulación (§16) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-5 space-y-5">
        <div>
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 inline-flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Protección temporal
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Excluye automáticamente fotografías o capturas recientes de la selección de limpieza.
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {TEMPORAL_OPTIONS.map((opt) => {
              const active = settings.temporalProtectionDays === opt.days;
              return (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => onUpdateSettings({ temporalProtectionDays: opt.days })}
                  className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                    active
                      ? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-600'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center gap-2">
            <label htmlFor="custom-days" className="text-xs text-slate-600 dark:text-slate-400">
              Personalizado (días):
            </label>
            <input
              id="custom-days"
              type="number"
              min={1}
              max={3650}
              value={customDaysInput}
              onChange={(e) => setCustomDaysInput(e.target.value)}
              className="w-20 min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={() => {
                const n = Math.max(1, Math.min(3650, parseInt(customDaysInput, 10) || 30));
                onUpdateSettings({ temporalProtectionDays: n });
              }}
              className={`min-h-[38px] px-3 rounded-lg border text-xs font-medium cursor-pointer ${
                !isPresetDays
                  ? 'border-teal-700 text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Aplicar
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <label className="flex items-start justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Modo simulación
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Permite probar el análisis, la selección y la papelera sin afectar archivos reales. Recomendado durante la primera revisión.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.simulationMode}
              onChange={(e) => onUpdateSettings({ simulationMode: e.target.checked })}
              className="mt-1 h-5 w-5 accent-teal-700 cursor-pointer shrink-0"
            />
          </label>

          <label className="flex items-start justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                <BatteryCharging className="w-4 h-4 text-slate-500" />
                Analizar solo mientras el dispositivo está cargando
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {capabilities.hasBatteryApi
                  ? 'Compatible en este navegador para reducir el consumo de batería.'
                  : 'Tu navegador no expone el estado de carga; esta preferencia se guardará para dispositivos compatibles.'}
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.onlyWhileCharging}
              onChange={(e) => onUpdateSettings({ onlyWhileCharging: e.target.checked })}
              className="mt-1 h-5 w-5 accent-teal-700 cursor-pointer shrink-0"
            />
          </label>
        </div>
      </section>

      {/* Gestión de carpetas (§4 y §11.2) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
              <FolderCog className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              Gestión de carpetas
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Configura qué carpetas incluir o excluir y el nivel de protección aplicado a cada una.
            </p>
          </div>
        </div>

        {folders.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
            Todavía no hay carpetas cargadas. Añade una carpeta desde Inicio para configurar sus reglas.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {folders.map((folder) => (
              <div
                key={folder.name}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FolderTypeIcon folderName={folder.name} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {folder.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {folder.count} imágenes · {formatBytes(folder.totalBytes)} · {folder.protectedCount} protegidas
                      {folder.isMessagingApp && ' · App de mensajería'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={folder.included ? folder.protectionLevel : 'excluded'}
                    onChange={(e) => {
                      const val = e.target.value as FolderProtectionLevel;
                      onUpdateFolderConfig(folder.name, {
                        included: val !== 'excluded',
                        protectionLevel: val,
                      });
                    }}
                    aria-label={`Nivel de protección para ${folder.name}`}
                    className="min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {(Object.keys(FOLDER_LEVEL_LABELS) as FolderProtectionLevel[]).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {FOLDER_LEVEL_LABELS[lvl]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Personalización: Palabras clave (§13) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-5 space-y-4">
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300 inline-flex items-center justify-center shrink-0">
            <KeyRound className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Palabras clave y aprendizaje local
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Personaliza términos separados por comas para detectar trabajo o proteger documentos importantes.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label htmlFor="work-kw" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Palabras clave de trabajo
            </label>
            <textarea
              id="work-kw"
              rows={2}
              value={workKwInput}
              onChange={(e) => setWorkKwInput(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div>
            <label htmlFor="imp-kw" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Palabras clave de documentos importantes (siempre a revisión)
            </label>
            <textarea
              id="imp-kw"
              rows={2}
              value={importantKwInput}
              onChange={(e) => setImportantKwInput(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveKeywords}
              className="min-h-[40px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium cursor-pointer"
            >
              Guardar palabras clave
            </button>
            <button
              type="button"
              onClick={onResetLearning}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restablecer aprendizaje ({settings.learningCount})
            </button>
          </div>
        </div>
      </section>

      {/* Pesos heurísticos transparentes (§6) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Puntuación heurística configurable
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Estos valores son orientativos (0–100). Las protecciones siempre tienen prioridad absoluta.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onUpdateSettings({ weights: { ...DEFAULT_SCORE_WEIGHTS } })}
            className="min-h-[36px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            Restaurar valores
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
          {(Object.keys(WEIGHT_LABELS) as Array<keyof ScoreWeights>).map((key) => {
            const val = settings.weights[key];
            const isPenalty = DEFAULT_SCORE_WEIGHTS[key] < 0;
            return (
              <div key={key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-700 dark:text-slate-300">{WEIGHT_LABELS[key]}</span>
                  <span
                    className={`font-mono tabular-nums font-medium ${
                      val < 0
                        ? 'text-teal-700 dark:text-teal-300'
                        : 'text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {val > 0 ? `+${val}` : val}
                  </span>
                </div>
                <input
                  type="range"
                  min={isPenalty ? -100 : 0}
                  max={isPenalty ? 0 : 60}
                  step={5}
                  value={val}
                  onChange={(e) => handleWeightChange(key, Number(e.target.value))}
                  className="w-full accent-teal-700 dark:accent-teal-400 cursor-pointer"
                />
              </div>
            );
          })}
        </div>
      </section>

      {/* Apariencia y PWA */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Tema de la interfaz
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Elige modo claro, oscuro o seguir la preferencia de tu teléfono.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 self-start">
            {([
              { id: 'light', label: 'Claro', icon: Sun },
              { id: 'dark', label: 'Oscuro', icon: Moon },
              { id: 'system', label: 'Sistema', icon: ShieldCheck },
            ] as Array<{ id: ThemeMode; label: string; icon: typeof Sun }>).map((opt) => {
              const Icon = opt.icon;
              const active = settings.theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: opt.id })}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Instalar en pantalla de inicio (sin conexión)
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Úsala como aplicación independiente desde Android, iOS o escritorio.
            </p>
          </div>
          <PWAInstallButton />
        </div>
      </section>

      {/* Capacidades locales y privacidad (§15) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Privacidad y motores locales activos
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
            No se almacenan copias completas de tus fotografías ni se realiza ninguna petición externa. Los datos de análisis y protecciones se guardan únicamente en la base local de este navegador (IndexedDB).
          </p>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
          <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
            <dt className="text-slate-500 dark:text-slate-400">Acceso a carpetas locales</dt>
            <dd className="font-medium text-slate-900 dark:text-slate-100">
              {capabilities.hasFileSystemAccess ? 'API nativa + Selector' : 'Selector estándar'}
            </dd>
          </div>
          <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
            <dt className="text-slate-500 dark:text-slate-400">Hashing SHA-256</dt>
            <dd className="font-medium text-slate-900 dark:text-slate-100">
              {capabilities.hasSubtleCrypto ? 'Activo localmente' : 'No disponible'}
            </dd>
          </div>
          <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
            <dt className="text-slate-500 dark:text-slate-400">Detección de rostros</dt>
            <dd className="font-medium text-slate-900 dark:text-slate-100">
              {capabilities.hasNativeFaceDetector ? 'FaceDetector nativo + piel' : 'Heurística local de piel'}
            </dd>
          </div>
          <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
            <dt className="text-slate-500 dark:text-slate-400">Detección de códigos QR</dt>
            <dd className="font-medium text-slate-900 dark:text-slate-100">
              {capabilities.hasNativeBarcodeDetector ? 'BarcodeDetector nativo' : 'Heurística local de patrón'}
            </dd>
          </div>
        </dl>

        <div className="pt-2">
          <button
            type="button"
            onClick={() => setShowClearConfirm(true)}
            className="min-h-[42px] px-4 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs sm:text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Borrar datos de análisis</span>
          </button>
        </div>
      </section>

      {showClearConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B24] p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Borrar datos locales de análisis
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Esta acción nunca elimina ninguna fotografía real de tu dispositivo. Puedes conservar tus protecciones manuales y favoritas.
            </p>
            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  onClearAnalysisData(true);
                  setShowClearConfirm(false);
                }}
                className="w-full min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium cursor-pointer"
              >
                Borrar análisis y conservar protecciones manuales
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearAnalysisData(false);
                  setShowClearConfirm(false);
                }}
                className="w-full min-h-[44px] rounded-xl border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-sm font-medium cursor-pointer"
              >
                Borrar todos los datos locales
              </button>
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="w-full min-h-[42px] rounded-xl text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

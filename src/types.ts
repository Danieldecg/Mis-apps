export type MainCategory =
  | 'candidate'      // Candidata a eliminar
  | 'review'         // Necesita revisión
  | 'protected'      // Fotografía o elemento protegido
  | 'keep';          // Conservar (baja puntuación)

export type ReviewStatus =
  | 'pending'
  | 'kept'           // Conservada manualmente
  | 'marked'         // Marcada para eliminar
  | 'trashed';       // Enviada a papelera (real o simulada)

export type ProtectionReason =
  | 'manual'
  | 'favorite'
  | 'folder_reinforced'
  | 'folder_excluded'
  | 'temporal'
  | 'content_person'
  | 'content_pet'
  | 'content_nature'
  | 'content_embedded_photo'
  | 'content_important_doc'
  | 'content_camera'
  | 'duplicate_keeper'
  | 'analysis_error';

export type FolderProtectionLevel =
  | 'reinforced'     // Protección reforzada (ej. DCIM/Camera)
  | 'conservative'   // Análisis conservador (ej. WhatsApp Images, Telegram)
  | 'normal'         // Análisis normal (ej. Screenshots, Download, Sent)
  | 'excluded';      // Excluida del análisis

export type SensitivityMode = 'conservative' | 'balanced' | 'aggressive';

export type ThemeMode = 'system' | 'light' | 'dark';

export type TabRoute = 'home' | 'review' | 'protected' | 'settings';

export type ReviewFilter =
  | 'all'
  | 'candidate'
  | 'review'
  | 'duplicates'
  | 'similar'
  | 'similar_ref';

export type GroupByMode = 'none' | 'date' | 'folder' | 'content' | 'similarity';

export type SortByMode = 'score' | 'size' | 'date' | 'name';

export interface ScoreWeights {
  abundantText: number;        // +35
  screenshotDetected: number;  // +25
  formStructure: number;       // +30
  messagingUI: number;         // +25
  uniformBackground: number;   // +10
  documentStructure: number;   // +20
  tableOrGrid: number;         // +20
  workKeywords: number;        // +15
  cameraOriginal: number;      // -30
  naturalScene: number;        // -50
  relevantPerson: number;      // -80
  embeddedPhoto: number;       // -60
  animalOrPet: number;         // -50
}

export interface ScoreContribution {
  key: keyof ScoreWeights;
  label: string;
  delta: number;
  detail?: string;
}

export interface ExifInfo {
  hasExif: boolean;
  make?: string;
  model?: string;
  dateTimeOriginal?: number;
  focalLength?: number;
  exposureTime?: number;
  fNumber?: number;
  iso?: number;
  software?: string;
  isCameraOriginal: boolean;
  isScreenshotSoftware: boolean;
}

export interface TextMetrics {
  estimatedLines: number;
  estimatedBlocks: number;
  estimatedWordDensity: number; // 0..100 proxy
  estimatedWords: number;       // heuristic count from connected ink glyphs / bands
  coverageRatio: number;        // 0..1 area occupied by text-like strokes
  alignmentScore: number;       // 0..1 paragraph left/column alignment
  contrastBimodality: number;   // 0..1 sharp dark-on-light or light-on-dark
  incidentalTextLikely: boolean;
  hasTableGrid: boolean;
  hasFormStructure: boolean;
  hasDocumentStructure: boolean;
  matchedWorkKeywords: string[];
  matchedImportantKeywords: string[];
}

export interface VisualSignals {
  uniformBackgroundRatio: number;  // 0..1
  colorEntropy: number;            // 0..1 (higher = continuous photographic spectrum)
  naturalSceneScore: number;       // 0..1 (sky, foliage, horizon, warm sunset)
  skinRatio: number;               // 0..1
  largestSkinBlobRatio: number;    // 0..1
  detectedFacesCount: number;      // native FaceDetector or skin blob heuristic
  faceMaxAreaRatio: number;        // distinguishes small avatar vs real person
  hasOnlySmallAvatar: boolean;
  hasEmbeddedPhoto: boolean;
  hasMessagingUI: boolean;
  hasScreenshotBars: boolean;
  hasPhoneAspectRatio: boolean;
  hasQrCode: boolean;
  petLikelihood: number;           // 0..1
  isScreenshotByNameOrFolder: boolean;
  hasFilenameHints: boolean;
}

export interface AnalysisSignals {
  exif: ExifInfo;
  text: TextMetrics;
  visual: VisualSignals;
  detectorsUsed: string[];
  failed?: boolean;
  errorMessage?: string;
}

export interface ImageRecord {
  id: string;                 // Stable key: `${folder}::${name}::${size}::${lastModified}`
  mediaKey: string;           // Relative path or filename identity
  name: string;
  folder: string;
  size: number;
  mimeType: string;
  width: number;
  height: number;
  createdAt: number;
  lastModified: number;
  contentHash?: string;       // SHA-256 hex (computed when byte size collides)
  dHash?: string;             // 64-bit hex perceptual hash
  layoutSig?: number[];       // 16-bin structural grid signature (0..1)
  signals?: AnalysisSignals;
  score: number;              // Normalized 0..100
  rawScore: number;
  contributions: ScoreContribution[];
  category: MainCategory;
  contentTag: string;         // Human-readable content label (ej. "Captura de formulario")
  explanation: string;        // Plain Spanish explanation
  isProtected: boolean;
  protectionReasons: ProtectionReason[];
  manualProtected: boolean;
  isFavorite: boolean;
  reviewStatus: ReviewStatus;
  duplicateGroupId?: string;
  isDuplicateKeeper?: boolean;
  similarityGroupId?: string;
  classifierVersion: number;
  analyzedAt?: number;
  processingState: 'pending' | 'analyzed' | 'error';
  selected: boolean;
  inTrash?: boolean;
  trashSimulated?: boolean;
  /** Runtime-only object URL (never persisted to IndexedDB) */
  objectUrl?: string;
  /** Runtime-only thumbnail data URL (small, optional) */
  thumbUrl?: string;
}

export type FolderQueueStatus = 'pending' | 'reviewed' | 'skipped';

export interface FolderConfig {
  name: string;
  included: boolean;
  protectionLevel: FolderProtectionLevel;
  userConfigured?: boolean;
  queueStatus?: FolderQueueStatus;
}

export interface FolderSummary {
  name: string;
  count: number;
  totalBytes: number;
  included: boolean;
  protectionLevel: FolderProtectionLevel;
  queueStatus: FolderQueueStatus;
  candidateCount: number;
  protectedCount: number;
  isMessagingApp: boolean;
}

export interface AppSettings {
  sensitivity: SensitivityMode;
  temporalProtectionDays: number; // 0 = sin restricción
  simulationMode: boolean;        // true por defecto
  theme: ThemeMode;
  gridColumns: number;            // 2..8
  onlyWhileCharging: boolean;
  workKeywords: string[];
  importantKeywords: string[];
  weights: ScoreWeights;
  lastScanAt?: number;
  lastScanDurationMs?: number;
  learningCount: number;
  rootFolderName?: string;
}

export interface ScanProgress {
  active: boolean;
  paused: boolean;
  cancelled: boolean;
  phase: 1 | 2 | 3 | 0;
  phaseLabel: string;
  total: number;
  processed: number;
  errors: number;
  currentFile: string;
  startedAt: number;
  estimatedRemainingMs?: number;
}

export interface TrashRecord {
  id: string;
  imageId: string;
  name: string;
  folder: string;
  size: number;
  category: MainCategory;
  score: number;
  explanation: string;
  contentTag: string;
  trashedAt: number;
  simulated: boolean;
  hadDuplicateGroup: boolean;
}

export interface EvaluationStats {
  totalReviewed: number;
  confirmedWorkCandidates: number;   // Usuario estuvo de acuerdo en descartar
  falsePositivesProtected: number;   // Era candidata y el usuario la protegió o conservó
  manuallyProtected: number;
  keptManually: number;
  markedManually: number;
}

export interface DecisionHistoryEntry {
  imageId: string;
  imageName: string;
  prevManualProtected: boolean;
  prevReviewStatus: ReviewStatus;
  prevSelected: boolean;
  prevFavorite: boolean;
  action: 'keep' | 'mark' | 'protect' | 'unprotect' | 'favorite';
  timestamp: number;
}

export interface DeviceCapabilities {
  hasFileSystemAccess: boolean;
  hasNativeFaceDetector: boolean;
  hasNativeBarcodeDetector: boolean;
  hasBatteryApi: boolean;
  hasSubtleCrypto: boolean;
}

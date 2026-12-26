import { AppSettings, FolderProtectionLevel, ProtectionReason, ScoreWeights, SensitivityMode } from './types';

export const CLASSIFIER_VERSION = 2;

export const DEFAULT_SCORE_WEIGHTS: ScoreWeights = {
  abundantText: 35,
  screenshotDetected: 25,
  formStructure: 30,
  messagingUI: 25,
  uniformBackground: 10,
  documentStructure: 20,
  tableOrGrid: 20,
  workKeywords: 15,
  cameraOriginal: -30,
  naturalScene: -50,
  relevantPerson: -80,
  embeddedPhoto: -60,
  animalOrPet: -50,
};

export const SENSITIVITY_CONFIG: Record<
  SensitivityMode,
  {
    label: string;
    threshold: number;
    description: string;
    warning?: string;
  }
> = {
  conservative: {
    label: 'Conservador',
    threshold: 90,
    description: 'Configuración predeterminada. Solo propone contenido de trabajo muy evidente con máxima protección personal.',
  },
  balanced: {
    label: 'Equilibrado',
    threshold: 80,
    description: 'Mayor capacidad de detección de capturas y documentos de trabajo manteniendo las protecciones fundamentales.',
  },
  aggressive: {
    label: 'Agresivo',
    threshold: 65,
    description: 'Propone un mayor número de imágenes para liberar más espacio.',
    warning: 'Modo agresivo activo: revisa cuidadosamente la selección antes de enviar nada a la papelera.',
  },
};

export const TEMPORAL_OPTIONS = [
  { days: 7, label: 'Últimos 7 días' },
  { days: 15, label: 'Últimos 15 días' },
  { days: 30, label: 'Últimos 30 días' },
  { days: 90, label: 'Últimos 90 días' },
  { days: 0, label: 'Sin restricción temporal' },
];

export const DEFAULT_WORK_KEYWORDS = [
  'captura', 'screenshot', 'screen', 'formulario', 'form', 'correo', 'email', 'mail',
  'excel', 'hoja', 'calculo', 'sheet', 'tabla', 'reporte', 'informe', 'reunion',
  'agenda', 'calendario', 'ticket', 'soporte', 'log', 'error', 'debug', 'panel',
  'dashboard', 'factura_borrador', 'presupuesto', 'pedido', 'envio', 'tracking',
  'confirmacion', 'albaran', 'codigo', 'whatsapp', 'telegram', 'reenviado', 'slack',
  'teams', 'zoom', 'meet', 'jira', 'trello', 'notion', 'presentacion', 'slide',
];

export const DEFAULT_IMPORTANT_KEYWORDS = [
  'dni', 'nie', 'pasaporte', 'passport', 'identidad', 'carnet', 'licencia', 'cedula',
  'contrato', 'contract', 'factura', 'invoice', 'recibo', 'justificante', 'banco',
  'bank', 'transferencia', 'iban', 'bizum', 'pago', 'payment', 'comprobante', 'nomina',
  'billete', 'vuelo', 'flight', 'boarding', 'embarque', 'tren', 'renfe', 'reserva',
  'booking', 'hotel', 'entrada', 'concierto', 'qr', 'receta', 'medico', 'medical',
  'salud', 'hospital', 'analitica', 'clinica', 'vacuna', 'certificado', 'diploma',
  'titulo', 'firmado', 'firma', 'notaria', 'escritura', 'seguro', 'poliza', 'impuesto',
  'hacienda', 'aeat', 'renta', 'irpf', 'multa', 'garantia',
];

export const DEFAULT_SETTINGS: AppSettings = {
  sensitivity: 'conservative',
  temporalProtectionDays: 30,
  simulationMode: true, // Activo por defecto en la primera prueba (§16)
  theme: 'system',
  gridColumns: 4,
  onlyWhileCharging: false,
  workKeywords: DEFAULT_WORK_KEYWORDS,
  importantKeywords: DEFAULT_IMPORTANT_KEYWORDS,
  weights: { ...DEFAULT_SCORE_WEIGHTS },
  learningCount: 0,
};

export const FOLDER_LEVEL_LABELS: Record<FolderProtectionLevel, string> = {
  reinforced: 'Protección reforzada',
  conservative: 'Análisis conservador',
  normal: 'Análisis normal',
  excluded: 'Excluida',
};

export const PROTECTION_REASON_LABELS: Record<ProtectionReason, string> = {
  manual: 'Protección manual',
  favorite: 'Favorita',
  folder_reinforced: 'Carpeta protegida (cámara/personal)',
  folder_excluded: 'Carpeta excluida por el usuario',
  temporal: 'Protección temporal (reciente)',
  content_person: 'Persona o rostro detectado',
  content_pet: 'Posible mascota o animal',
  content_nature: 'Escena natural o paisaje',
  content_embedded_photo: 'Fotografía incrustada en captura',
  content_important_doc: 'Posible documento importante',
  content_camera: 'Fotografía original de cámara',
  duplicate_keeper: 'Copia conservada de duplicado exacto',
  analysis_error: 'Conservada por incertidumbre técnica',
};

export const WEIGHT_LABELS: Record<keyof ScoreWeights, string> = {
  abundantText: 'Texto abundante',
  screenshotDetected: 'Captura de pantalla identificada',
  formStructure: 'Estructura de formulario',
  messagingUI: 'Interfaz de mensajería',
  uniformBackground: 'Fondo uniforme',
  documentStructure: 'Estructura de documento',
  tableOrGrid: 'Tabla o cuadrícula',
  workKeywords: 'Palabras clave de trabajo',
  cameraOriginal: 'Fotografía original de cámara',
  naturalScene: 'Escena natural o paisaje',
  relevantPerson: 'Persona relevante detectada',
  embeddedPhoto: 'Fotografía incrustada',
  animalOrPet: 'Animal o mascota',
};

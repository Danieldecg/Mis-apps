import {
  CLASSIFIER_VERSION,
  SENSITIVITY_CONFIG,
} from '../constants';
import {
  AppSettings,
  FolderConfig,
  FolderProtectionLevel,
  ImageRecord,
  MainCategory,
  ProtectionReason,
  ScoreContribution,
} from '../types';
import {
  cosineSimilarity,
  getFolderProtectionDefault,
  hammingDistanceHex,
  isCameraFolder,
  isMessagingFolder,
} from './format';

/**
 * Determina el nivel de protección efectivo de una carpeta.
 */
export function resolveFolderConfig(
  folderName: string,
  folderConfigs: Map<string, FolderConfig>
): FolderConfig {
  const existing = folderConfigs.get(folderName);
  if (existing) return existing;
  const level: FolderProtectionLevel = getFolderProtectionDefault(folderName);
  return {
    name: folderName,
    included: level !== 'excluded',
    protectionLevel: level,
  };
}

/**
 * Motor de clasificación independiente de la interfaz (§6).
 * Las reglas de protección tienen prioridad absoluta sobre la puntuación.
 */
export function classifySingleRecord(
  record: ImageRecord,
  settings: AppSettings,
  folderConfig: FolderConfig,
  nowMs: number = Date.now()
): ImageRecord {
  const weights = settings.weights;
  const threshold = SENSITIVITY_CONFIG[settings.sensitivity].threshold;
  const protectionReasons: ProtectionReason[] = [];
  const contributions: ScoreContribution[] = [];

  // Protecciones explícitas del usuario
  if (record.manualProtected) protectionReasons.push('manual');
  if (record.isFavorite) protectionReasons.push('favorite');

  // Protecciones de carpeta
  if (!folderConfig.included || folderConfig.protectionLevel === 'excluded') {
    protectionReasons.push('folder_excluded');
  } else if (folderConfig.protectionLevel === 'reinforced') {
    protectionReasons.push('folder_reinforced');
  }

  // Protección temporal (valor predeterminado: últimos 30 días)
  if (settings.temporalProtectionDays > 0) {
    const cutoff = nowMs - settings.temporalProtectionDays * 24 * 60 * 60 * 1000;
    const refDate = record.signals?.exif.dateTimeOriginal || record.createdAt || record.lastModified;
    if (refDate >= cutoff) {
      protectionReasons.push('temporal');
    }
  }

  // Incertidumbre técnica o error de lectura -> conservar / revisión segura
  if (record.processingState === 'error' || !record.signals || record.signals.failed) {
    if (!protectionReasons.includes('analysis_error')) {
      protectionReasons.push('analysis_error');
    }
    return {
      ...record,
      score: 0,
      rawScore: 0,
      contributions: [],
      category: 'protected',
      contentTag: 'Error de lectura',
      explanation: 'No se pudo analizar la imagen con seguridad; se conserva automáticamente para evitar eliminaciones accidentales.',
      isProtected: true,
      protectionReasons: Array.from(new Set(protectionReasons)),
      classifierVersion: CLASSIFIER_VERSION,
      selected: false,
    };
  }

  const { exif, text, visual } = record.signals;

  // --- REGLAS DE TRABAJO (evitando doble contabilización) ---
  let scoreRaw = 0;

  const isScreenshot =
    visual.hasScreenshotBars ||
    (visual.isScreenshotByNameOrFolder && (visual.uniformBackgroundRatio > 0.35 || visual.hasPhoneAspectRatio)) ||
    exif.isScreenshotSoftware;

  const hasAbundantText =
    !text.incidentalTextLikely &&
    (text.estimatedWords >= 45 || text.coverageRatio >= 0.2 || text.estimatedWordDensity >= 42);

  if (hasAbundantText) {
    contributions.push({
      key: 'abundantText',
      label: 'Texto abundante',
      delta: weights.abundantText,
      detail: `~${text.estimatedWords} palabras estimadas en ${text.estimatedBlocks} bloques`,
    });
    scoreRaw += weights.abundantText;
  }

  if (isScreenshot) {
    contributions.push({
      key: 'screenshotDetected',
      label: 'Captura de pantalla identificada',
      delta: weights.screenshotDetected,
      detail: visual.hasScreenshotBars ? 'Barras de interfaz detectadas' : 'Proporción y nombre de captura',
    });
    scoreRaw += weights.screenshotDetected;
  }

  // Evitar sumar formulario + tabla + documento como triples redundantes completos:
  // si hay formulario, ya implica estructura estructurada; solo sumar documento/tabla si realmente se distinguen.
  if (text.hasFormStructure) {
    contributions.push({
      key: 'formStructure',
      label: 'Estructura de formulario',
      delta: weights.formStructure,
      detail: 'Campos alineados y bloques rectangulares',
    });
    scoreRaw += weights.formStructure;
  } else if (text.hasTableGrid) {
    contributions.push({
      key: 'tableOrGrid',
      label: 'Tabla o cuadrícula',
      delta: weights.tableOrGrid,
      detail: 'Líneas horizontales y verticales regulares',
    });
    scoreRaw += weights.tableOrGrid;
  } else if (text.hasDocumentStructure && !hasAbundantText) {
    // Solo se añade estructura de documento si no se contabilizó ya como texto abundante equivalente
    contributions.push({
      key: 'documentStructure',
      label: 'Estructura de documento',
      delta: weights.documentStructure,
      detail: 'Alineación tipo párrafo sobre fondo claro',
    });
    scoreRaw += weights.documentStructure;
  } else if (text.hasDocumentStructure && text.alignmentScore > 0.65) {
    contributions.push({
      key: 'documentStructure',
      label: 'Estructura de documento',
      delta: Math.round(weights.documentStructure * 0.75),
      detail: 'Párrafos y márgenes uniformes',
    });
    scoreRaw += Math.round(weights.documentStructure * 0.75);
  }

  if (visual.hasMessagingUI) {
    contributions.push({
      key: 'messagingUI',
      label: 'Interfaz de mensajería',
      delta: weights.messagingUI,
      detail: 'Burbujas de conversación y fondo uniforme',
    });
    scoreRaw += weights.messagingUI;
  }

  if (visual.uniformBackgroundRatio >= 0.48 && !visual.hasMessagingUI) {
    // Evitar doble contabilización si ya se sumó por interfaz de mensajería con fondo uniforme
    contributions.push({
      key: 'uniformBackground',
      label: 'Fondo uniforme',
      delta: weights.uniformBackground,
      detail: `${Math.round(visual.uniformBackgroundRatio * 100)}% de superficie plana`,
    });
    scoreRaw += weights.uniformBackground;
  }

  if (text.matchedWorkKeywords.length > 0) {
    contributions.push({
      key: 'workKeywords',
      label: 'Palabras clave de trabajo',
      delta: weights.workKeywords,
      detail: text.matchedWorkKeywords.slice(0, 3).join(', '),
    });
    scoreRaw += weights.workKeywords;
  }

  // --- REGLAS DE PROTECCIÓN PERSONAL ---
  const isOriginalCamera = exif.isCameraOriginal && !isScreenshot;
  if (isOriginalCamera) {
    contributions.push({
      key: 'cameraOriginal',
      label: 'Fotografía original de cámara',
      delta: weights.cameraOriginal,
      detail: [exif.make, exif.model].filter(Boolean).join(' ') || 'Metadatos EXIF de cámara',
    });
    scoreRaw += weights.cameraOriginal;
    if (folderConfig.protectionLevel !== 'normal') {
      protectionReasons.push('content_camera');
    }
  }

  // Persona relevante (distinguiendo pequeño avatar de conversación)
  const relevantPersonDetected =
    (visual.detectedFacesCount > 0 && !visual.hasOnlySmallAvatar) ||
    (!isScreenshot && visual.largestSkinBlobRatio >= 0.045) ||
    (isScreenshot && visual.faceMaxAreaRatio >= 0.028);

  if (relevantPersonDetected) {
    contributions.push({
      key: 'relevantPerson',
      label: 'Persona relevante detectada',
      delta: weights.relevantPerson,
      detail:
        visual.detectedFacesCount > 0
          ? `${visual.detectedFacesCount} rostro${visual.detectedFacesCount === 1 ? '' : 's'} detectado${visual.detectedFacesCount === 1 ? '' : 's'}`
          : 'Presencia probable de persona en primer plano',
    });
    scoreRaw += weights.relevantPerson;
    protectionReasons.push('content_person');
  }

  // Fotografía incrustada dentro de una captura
  if (isScreenshot && visual.hasEmbeddedPhoto) {
    contributions.push({
      key: 'embeddedPhoto',
      label: 'Fotografía incrustada',
      delta: weights.embeddedPhoto,
      detail: 'Región fotográfica de alta entropía dentro de la captura',
    });
    scoreRaw += weights.embeddedPhoto;
    protectionReasons.push('content_embedded_photo');
  }

  // Escena natural / paisaje
  if (visual.naturalSceneScore >= 0.52 && !isScreenshot) {
    contributions.push({
      key: 'naturalScene',
      label: 'Escena natural o paisaje',
      delta: weights.naturalScene,
      detail: 'Gradientes de cielo, vegetación o entorno exterior',
    });
    scoreRaw += weights.naturalScene;
    protectionReasons.push('content_nature');
  }

  // Mascota o animal (heurística conservadora)
  if (visual.petLikelihood >= 0.58 && !isScreenshot && !hasAbundantText) {
    contributions.push({
      key: 'animalOrPet',
      label: 'Posible animal o mascota',
      delta: weights.animalOrPet,
      detail: 'Textura orgánica y paleta natural característica',
    });
    scoreRaw += weights.animalOrPet;
    protectionReasons.push('content_pet');
  }

  // Documentos importantes (QR, DNI, pasaporte, factura, justificante, receta, etc.) -> revisión obligatoria
  const hasImportantDocSignals =
    text.matchedImportantKeywords.length > 0 || visual.hasQrCode;
  if (hasImportantDocSignals) {
    protectionReasons.push('content_important_doc');
  }

  // Copia conservada de duplicado exacto
  if (record.duplicateGroupId && record.isDuplicateKeeper) {
    protectionReasons.push('duplicate_keeper');
  }

  const normalizedScore = Math.max(0, Math.min(100, Math.round(scoreRaw)));

  // Clasificación con prioridad absoluta de protecciones (§6 y §12)
  const hardProtectionReasons = protectionReasons.filter(
    (r) =>
      r === 'manual' ||
      r === 'favorite' ||
      r === 'folder_excluded' ||
      r === 'folder_reinforced' ||
      r === 'temporal' ||
      r === 'content_person' ||
      r === 'content_nature' ||
      r === 'content_pet' ||
      r === 'content_embedded_photo' ||
      r === 'duplicate_keeper' ||
      r === 'analysis_error'
  );

  // Ajuste de carpeta conservadora: nunca marcar candidata automática sin umbral alto (+10)
  const effectiveThreshold =
    folderConfig.protectionLevel === 'conservative'
      ? Math.min(95, threshold + 10)
      : threshold;

  let category: MainCategory;
  let isProtected = false;

  if (
    record.manualProtected ||
    record.isFavorite ||
    !folderConfig.included ||
    folderConfig.protectionLevel === 'excluded' ||
    folderConfig.protectionLevel === 'reinforced' ||
    protectionReasons.includes('temporal') ||
    protectionReasons.includes('content_person') ||
    protectionReasons.includes('content_nature') ||
    protectionReasons.includes('content_pet') ||
    protectionReasons.includes('duplicate_keeper')
  ) {
    category = 'protected';
    isProtected = true;
  } else if (hasImportantDocSignals || protectionReasons.includes('content_embedded_photo')) {
    // Nunca eliminar automáticamente documentos importantes o capturas con fotos incrustadas -> revisión manual
    category = 'review';
    isProtected = protectionReasons.includes('content_embedded_photo');
  } else if (normalizedScore >= effectiveThreshold) {
    category = 'candidate';
  } else if (normalizedScore >= 30) {
    category = 'review';
  } else {
    category = 'keep';
  }

  // Si el usuario marcó manualmente conservar, respetar en visualización pero no forzar candidata
  if (record.reviewStatus === 'kept' && category === 'candidate') {
    category = 'keep';
  }

  // Etiqueta de contenido comprensible para agrupación (§10.2)
  const contentTag = inferContentTag(record, isScreenshot, hasAbundantText, hasImportantDocSignals);

  // Explicación natural en español (§6)
  const explanation = buildExplanation({
    isScreenshot,
    hasAbundantText,
    text,
    visual,
    exif,
    hasImportantDocSignals,
    hardProtectionReasons,
    relevantPersonDetected,
    isOriginalCamera,
  });

  // Las protegidas y dudosas nunca deben permanecer seleccionadas
  const shouldKeepSelection = isProtected ? false : record.selected;

  return {
    ...record,
    score: normalizedScore,
    rawScore: scoreRaw,
    contributions,
    category,
    contentTag,
    explanation,
    isProtected,
    protectionReasons: Array.from(new Set(protectionReasons)),
    classifierVersion: CLASSIFIER_VERSION,
    selected: shouldKeepSelection,
  };
}

function inferContentTag(
  record: ImageRecord,
  isScreenshot: boolean,
  hasAbundantText: boolean,
  hasImportantDoc: boolean
): string {
  const s = record.signals;
  if (!s) return 'Sin analizar';
  if (s.visual.hasQrCode) return 'Imagen con código QR';
  if (hasImportantDoc) return 'Documento importante';
  if (s.text.hasFormStructure) return 'Captura de formulario';
  if (s.visual.hasMessagingUI) return 'Captura de conversación';
  if (s.text.hasTableGrid) return 'Tabla u hoja de cálculo';
  if (isScreenshot && s.visual.hasEmbeddedPhoto) return 'Captura con foto incrustada';
  if (isScreenshot) return 'Captura de pantalla';
  if (s.text.hasDocumentStructure || hasAbundantText) return 'Documento o texto';
  if (s.visual.detectedFacesCount > 0 && !s.visual.hasOnlySmallAvatar) return 'Fotografía con personas';
  if (s.visual.naturalSceneScore >= 0.52) return 'Paisaje o naturaleza';
  if (s.visual.petLikelihood >= 0.58) return 'Mascota o animal';
  if (s.exif.isCameraOriginal) return 'Fotografía de cámara';
  return 'Imagen general';
}

function buildExplanation(ctx: {
  isScreenshot: boolean;
  hasAbundantText: boolean;
  text: NonNullable<ImageRecord['signals']>['text'];
  visual: NonNullable<ImageRecord['signals']>['visual'];
  exif: NonNullable<ImageRecord['signals']>['exif'];
  hasImportantDocSignals: boolean;
  hardProtectionReasons: ProtectionReason[];
  relevantPersonDetected: boolean;
  isOriginalCamera: boolean;
}): string {
  const parts: string[] = [];

  if (ctx.isScreenshot) {
    parts.push('Captura de pantalla');
  } else if (ctx.isOriginalCamera) {
    const cam = [ctx.exif.make, ctx.exif.model].filter(Boolean).join(' ');
    parts.push(cam ? `Fotografía original (${cam})` : 'Fotografía original de cámara');
  } else if (ctx.visual.naturalSceneScore >= 0.52) {
    parts.push('Escena natural o paisaje');
  } else if (ctx.visual.petLikelihood >= 0.58) {
    parts.push('Posible fotografía de mascota o animal');
  } else if (ctx.text.hasDocumentStructure) {
    parts.push('Imagen con estructura documental');
  } else {
    parts.push('Imagen analizada localmente');
  }

  if (ctx.hasAbundantText) {
    parts.push(`con ~${ctx.text.estimatedWords} palabras estimadas`);
  } else if (ctx.text.incidentalTextLikely && ctx.text.estimatedWords > 5) {
    parts.push('con posible texto incidental de fondo');
  }

  if (ctx.text.hasFormStructure) {
    parts.push('estructura de formulario');
  } else if (ctx.visual.hasMessagingUI) {
    parts.push('interfaz de conversación');
  } else if (ctx.text.hasTableGrid) {
    parts.push('cuadrícula o tabla');
  }

  if (ctx.visual.hasQrCode) {
    parts.push('código QR detectado (revisión recomendada)');
  } else if (ctx.text.matchedImportantKeywords.length > 0) {
    parts.push(`posible documento importante (${ctx.text.matchedImportantKeywords.slice(0, 2).join(', ')})`);
  }

  if (ctx.relevantPersonDetected) {
    parts.push(
      ctx.visual.detectedFacesCount > 0
        ? `${ctx.visual.detectedFacesCount} rostro${ctx.visual.detectedFacesCount === 1 ? '' : 's'} detectado${ctx.visual.detectedFacesCount === 1 ? '' : 's'}`
        : 'presencia probable de persona'
    );
  } else if (ctx.visual.hasOnlySmallAvatar) {
    parts.push('solo avatar pequeño detectado');
  } else if (ctx.isScreenshot || ctx.hasAbundantText) {
    parts.push('sin personas detectadas');
  }

  if (ctx.isScreenshot && ctx.visual.hasEmbeddedPhoto) {
    parts.push('fotografía incrustada protegida');
  }

  if (ctx.hardProtectionReasons.includes('manual')) {
    parts.push('protegida manualmente');
  } else if (ctx.hardProtectionReasons.includes('favorite')) {
    parts.push('marcada como favorita');
  } else if (ctx.hardProtectionReasons.includes('temporal')) {
    parts.push('reciente (protección temporal)');
  } else if (ctx.hardProtectionReasons.includes('folder_reinforced')) {
    parts.push('en carpeta con protección reforzada');
  } else if (ctx.hardProtectionReasons.includes('folder_excluded')) {
    parts.push('en carpeta excluida');
  }

  const sentence = parts.join(', ');
  return sentence.charAt(0).toUpperCase() + sentence.slice(1) + '.';
}

/**
 * Agrupación eficiente de duplicados exactos (§8).
 * Paso 1: ya solo se calcula SHA-256 en colisiones de tamaño.
 * Paso 2: agrupa por SHA-256 exacto y elige la copia más segura a conservar.
 */
export function assignDuplicateGroups(
  records: ImageRecord[],
  folderConfigs: Map<string, FolderConfig>
): ImageRecord[] {
  const byHash = new Map<string, ImageRecord[]>();
  const activeRecords = records.filter((r) => !r.inTrash);

  for (const r of activeRecords) {
    if (!r.contentHash) continue;
    const list = byHash.get(r.contentHash) ?? [];
    list.push(r);
    byHash.set(r.contentHash, list);
  }

  const keeperMap = new Map<string, string>(); // imageId -> groupId
  const groupMap = new Map<string, string>();

  let groupIndex = 1;
  for (const [hash, items] of byHash.entries()) {
    if (items.length < 2) continue;
    const groupId = `dup_${groupIndex++}_${hash.slice(0, 8)}`;

    // Prioridad de conservación (§8):
    // 1. Protegidas manualmente
    // 2. Favoritas
    // 3. Carpetas personales / reforzadas
    // 4. Carpeta original de cámara
    // 5. Fuera de apps de mensajería
    // 6. Más antigua (original)
    const sorted = [...items].sort((a, b) => {
      if (a.manualProtected !== b.manualProtected) return a.manualProtected ? -1 : 1;
      if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
      const fa = resolveFolderConfig(a.folder, folderConfigs).protectionLevel === 'reinforced';
      const fb = resolveFolderConfig(b.folder, folderConfigs).protectionLevel === 'reinforced';
      if (fa !== fb) return fa ? -1 : 1;
      const ca = isCameraFolder(a.folder);
      const cb = isCameraFolder(b.folder);
      if (ca !== cb) return ca ? -1 : 1;
      const ma = isMessagingFolder(a.folder);
      const mb = isMessagingFolder(b.folder);
      if (ma !== mb) return ma ? 1 : -1;
      return (a.createdAt || a.lastModified) - (b.createdAt || b.lastModified);
    });

    const keeper = sorted[0];
    keeperMap.set(keeper.id, groupId);
    for (const item of items) {
      groupMap.set(item.id, groupId);
    }
  }

  return records.map((r) => {
    const gId = groupMap.get(r.id);
    if (!gId) {
      return {
        ...r,
        duplicateGroupId: undefined,
        isDuplicateKeeper: undefined,
      };
    }
    return {
      ...r,
      duplicateGroupId: gId,
      isDuplicateKeeper: keeperMap.has(r.id),
    };
  });
}

/**
 * Agrupación visual eficiente evitando comparaciones O(n²) exhaustivas (§9).
 * Utiliza bandas de prefijo del hash perceptual (64-bit dHash) + firma estructural.
 */
export function assignSimilarityGroups(records: ImageRecord[]): ImageRecord[] {
  const buckets = new Map<string, ImageRecord[]>();
  const analyzed = records.filter((r) => !r.inTrash && r.dHash && r.processingState === 'analyzed');

  // Bandas LSH simples sobre el dHash de 16 caracteres hex (4 bandas de 4 chars)
  for (const r of analyzed) {
    const h = r.dHash!;
    const bands = [
      `0:${h.slice(0, 4)}`,
      `1:${h.slice(4, 8)}`,
      `2:${h.slice(8, 12)}`,
      `3:${h.slice(12, 16)}`,
    ];
    for (const b of bands) {
      const arr = buckets.get(b) ?? [];
      arr.push(r);
      buckets.set(b, arr);
    }
  }

  // Union-Find para clustering rápido
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let cur = x;
    while (parent.get(cur) !== cur) {
      cur = parent.get(cur)!;
    }
    return cur;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (const r of analyzed) parent.set(r.id, r.id);

  for (const list of buckets.values()) {
    if (list.length < 2 || list.length > 180) continue; // cap anti-degeneración en galerías masivas
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        // No agrupar duplicados exactos como simplemente "similares"
        if (a.duplicateGroupId && a.duplicateGroupId === b.duplicateGroupId) continue;
        const hDist = hammingDistanceHex(a.dHash!, b.dHash!);
        const layoutSim = cosineSimilarity(a.layoutSig, b.layoutSig);
        if (hDist <= 10 || (hDist <= 16 && layoutSim >= 0.92)) {
          union(a.id, b.id);
        }
      }
    }
  }

  const clusters = new Map<string, string[]>();
  for (const r of analyzed) {
    const root = find(r.id);
    const arr = clusters.get(root) ?? [];
    arr.push(r.id);
    clusters.set(root, arr);
  }

  const simMap = new Map<string, string>();
  let simIdx = 1;
  for (const memberIds of clusters.values()) {
    if (memberIds.length < 2) continue;
    const gId = `sim_${simIdx++}`;
    for (const id of memberIds) simMap.set(id, gId);
  }

  return records.map((r) => ({
    ...r,
    similarityGroupId: simMap.get(r.id),
  }));
}

/**
 * Reclasifica toda la galería en memoria tras cambios de sensibilidad, reglas o protecciones.
 */
export function reclassifyAll(
  records: ImageRecord[],
  settings: AppSettings,
  folderConfigs: Map<string, FolderConfig>
): ImageRecord[] {
  const now = Date.now();
  const withDups = assignDuplicateGroups(records, folderConfigs);
  const withSim = assignSimilarityGroups(withDups);
  return withSim.map((r) => {
    if (r.inTrash) return r;
    const fc = resolveFolderConfig(r.folder, folderConfigs);
    return classifySingleRecord(r, settings, fc, now);
  });
}

/**
 * Busca imágenes visualmente similares a una referencia (§9).
 */
export function findSimilarToReference(
  ref: ImageRecord,
  allRecords: ImageRecord[]
): Array<{ record: ImageRecord; similarityScore: number }> {
  if (!ref.dHash) return [];
  const results: Array<{ record: ImageRecord; similarityScore: number }> = [];
  for (const r of allRecords) {
    if (r.id === ref.id || r.inTrash || !r.dHash) continue;
    const hDist = hammingDistanceHex(ref.dHash, r.dHash);
    const layoutSim = cosineSimilarity(ref.layoutSig, r.layoutSig);
    const hashSim = Math.max(0, 1 - hDist / 64);
    const combined = hashSim * 0.65 + layoutSim * 0.35;
    if (hDist <= 18 || (hDist <= 24 && layoutSim >= 0.88)) {
      results.push({ record: r, similarityScore: Math.round(combined * 100) });
    }
  }
  return results.sort((a, b) => b.similarityScore - a.similarityScore);
}

/**
 * Calcula el espacio potencialmente recuperable sin duplicar categorías solapadas (§7).
 */
export function computeRecoverableBytes(records: ImageRecord[]): {
  totalBytes: number;
  uniqueIds: Set<string>;
} {
  const uniqueIds = new Set<string>();
  let totalBytes = 0;
  for (const r of records) {
    if (r.inTrash || r.isProtected) continue;
    const isCandidate = r.category === 'candidate';
    const isRemovableDuplicate = Boolean(r.duplicateGroupId && !r.isDuplicateKeeper);
    if ((isCandidate || isRemovableDuplicate) && !uniqueIds.has(r.id)) {
      uniqueIds.add(r.id);
      totalBytes += r.size;
    }
  }
  return { totalBytes, uniqueIds };
}

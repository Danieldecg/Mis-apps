import exifr from 'exifr';
import {
  AnalysisSignals,
  AppSettings,
  ExifInfo,
  TextMetrics,
  VisualSignals,
} from '../types';
import { isScreenshotFolderOrName } from './format';

interface NativeFaceDetector {
  detect: (source: ImageBitmapSource) => Promise<Array<{ boundingBox: DOMRectReadOnly }>>;
}

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<Array<{ format: string; rawValue: string }>>;
}

export async function computeSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(hashBuffer);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

async function parseExifSafely(file: File): Promise<ExifInfo> {
  try {
    const data = await exifr.parse(file, {
      pick: [
        'Make',
        'Model',
        'DateTimeOriginal',
        'CreateDate',
        'FocalLength',
        'ExposureTime',
        'FNumber',
        'ISO',
        'Software',
      ],
    });
    if (!data || typeof data !== 'object') {
      return {
        hasExif: false,
        isCameraOriginal: false,
        isScreenshotSoftware: false,
      };
    }

    const make = typeof data.Make === 'string' ? data.Make.trim() : undefined;
    const model = typeof data.Model === 'string' ? data.Model.trim() : undefined;
    const software = typeof data.Software === 'string' ? data.Software.trim() : undefined;
    const dt =
      data.DateTimeOriginal instanceof Date
        ? data.DateTimeOriginal.getTime()
        : data.CreateDate instanceof Date
          ? data.CreateDate.getTime()
          : undefined;
    const focalLength = typeof data.FocalLength === 'number' ? data.FocalLength : undefined;
    const exposureTime = typeof data.ExposureTime === 'number' ? data.ExposureTime : undefined;
    const fNumber = typeof data.FNumber === 'number' ? data.FNumber : undefined;
    const iso = typeof data.ISO === 'number' ? data.ISO : undefined;

    const swLower = (software || '').toLowerCase();
    const isScreenshotSoftware =
      swLower.includes('screenshot') ||
      swLower.includes('snipping') ||
      swLower.includes('android') && !make && !focalLength;

    const isCameraOriginal = Boolean(
      (make || model) && (focalLength || exposureTime || fNumber || iso) && !isScreenshotSoftware
    );

    return {
      hasExif: Boolean(make || model || dt || focalLength || exposureTime || software),
      make,
      model,
      dateTimeOriginal: dt,
      focalLength,
      exposureTime,
      fNumber,
      iso,
      software,
      isCameraOriginal,
      isScreenshotSoftware,
    };
  } catch {
    // La ausencia de EXIF nunca se interpreta como prueba de que no es personal (§5.3)
    return {
      hasExif: false,
      isCameraOriginal: false,
      isScreenshotSoftware: false,
    };
  }
}

function matchKeywords(source: string, keywords: string[]): string[] {
  const lower = source.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const matched: string[] = [];
  for (const kw of keywords) {
    const clean = kw.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (!clean) continue;
    if (lower.includes(clean)) {
      matched.push(kw.trim());
    }
  }
  return Array.from(new Set(matched));
}

function computeDHashAndLayout(
  img: CanvasImageSource,
  w: number,
  h: number
): { dHash: string; layoutSig: number[] } {
  // dHash: 9x8 escala de grises
  const c = document.createElement('canvas');
  c.width = 9;
  c.height = 8;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { dHash: '0000000000000000', layoutSig: new Array(16).fill(0) };

  ctx.drawImage(img, 0, 0, w, h, 0, 0, 9, 8);
  const data = ctx.getImageData(0, 0, 9, 8).data;
  let bits = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const i1 = (y * 9 + x) * 4;
      const i2 = (y * 9 + x + 1) * 4;
      const l1 = 0.299 * data[i1] + 0.587 * data[i1 + 1] + 0.114 * data[i1 + 2];
      const l2 = 0.299 * data[i2] + 0.587 * data[i2 + 1] + 0.114 * data[i2 + 2];
      bits += l1 > l2 ? '1' : '0';
    }
  }
  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }

  // Signature estructural 4x4 (16 celdas de energía/luminancia)
  const sc = document.createElement('canvas');
  sc.width = 4;
  sc.height = 4;
  const sctx = sc.getContext('2d', { willReadFrequently: true });
  const layoutSig: number[] = [];
  if (sctx) {
    sctx.drawImage(img, 0, 0, w, h, 0, 0, 4, 4);
    const sd = sctx.getImageData(0, 0, 4, 4).data;
    for (let i = 0; i < 16; i++) {
      const o = i * 4;
      const lum = (0.299 * sd[o] + 0.587 * sd[o + 1] + 0.114 * sd[o + 2]) / 255;
      layoutSig.push(Number(lum.toFixed(3)));
    }
  }
  return { dHash: hex, layoutSig };
}

function isSkinRgb(r: number, g: number, b: number): boolean {
  // Heurística clásica YCbCr robusta para tonos de piel variados
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  return y > 55 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173;
}

function analyzeCanvasPixels(
  img: CanvasImageSource,
  origW: number,
  origH: number,
  folder: string,
  fileName: string,
  settings: AppSettings
): { text: TextMetrics; visual: VisualSignals } {
  const maxDim = 240;
  const scale = Math.min(1, maxDim / Math.max(origW, origH));
  const w = Math.max(24, Math.round(origW * scale));
  const h = Math.max(24, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo local');
  }
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const totalPixels = w * h;

  const lum = new Uint8Array(totalPixels);
  const colorHist = new Map<number, number>();
  let skinCount = 0;
  let skyBlueCount = 0;
  let foliageGreenCount = 0;
  let warmSunsetCount = 0;
  let furToneCount = 0;
  let darkCount = 0;
  let brightCount = 0;

  // Mapa binario de piel (reducido 4x) para estimar el mayor bloque conectado
  const gw = Math.ceil(w / 4);
  const gh = Math.ceil(h / 4);
  const skinGrid = new Uint8Array(gw * gh);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const o = p * 4;
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];

      const l = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      lum[p] = l;
      if (l < 70) darkCount++;
      else if (l > 205) brightCount++;

      // Cuantización de color a 4 bits por canal (4096 buckets)
      const q = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      colorHist.set(q, (colorHist.get(q) || 0) + 1);

      if (isSkinRgb(r, g, b)) {
        skinCount++;
        skinGrid[Math.floor(y / 4) * gw + Math.floor(x / 4)] = 1;
      }

      // Escena natural: cielo azul en mitad superior, vegetación verde, tonos atardecer
      if (y < h * 0.55 && b > r + 18 && b > g + 8 && b > 105) {
        skyBlueCount++;
      }
      if (g > r + 12 && g > b + 15 && g > 50 && g < 210) {
        foliageGreenCount++;
      }
      if (r > g + 22 && g > b + 20 && r > 140 && y < h * 0.65) {
        warmSunsetCount++;
      }
      // Pelaje cálido / ocre / marrón natural (solo indicio conservador)
      if (r > 70 && r < 210 && g > 45 && g < 165 && b > 25 && b < 120 && r - b > 30 && Math.abs(r - g) < 55) {
        furToneCount++;
      }
    }
  }

  // Mayor color dominante + top-3 cobertura de fondo uniforme
  const sortedBuckets = Array.from(colorHist.values()).sort((a, b) => b - a);
  const top3Sum = (sortedBuckets[0] || 0) + (sortedBuckets[1] || 0) + (sortedBuckets[2] || 0);
  const uniformBackgroundRatio = Math.min(1, top3Sum / totalPixels);

  // Entropía normalizada de color (0..1)
  let entropy = 0;
  for (const cnt of sortedBuckets) {
    const prob = cnt / totalPixels;
    if (prob > 0) entropy -= prob * Math.log2(prob);
  }
  const colorEntropy = Math.min(1, entropy / 9.5);

  // Bimodalidad de contraste (alto en texto negro/blanco o modo oscuro)
  const extremeRatio = (darkCount + brightCount) / totalPixels;
  const contrastBimodality = Math.min(1, extremeRatio * 1.15);

  // --- DETECCIÓN DE LÍNEAS DE TEXTO, TABLAS Y FORMULARIOS ---
  const rowEdgeCounts = new Uint16Array(h);
  const rowFlatCounts = new Uint16Array(h);
  const colEdgeCounts = new Uint16Array(w);
  let strongEdgePixels = 0;
  let longHorizLines = 0;
  let longVertLines = 0;

  for (let y = 1; y < h - 1; y++) {
    let horizRun = 0;
    let maxRun = 0;
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      const dx = Math.abs(lum[p + 1] - lum[p - 1]);
      const dy = Math.abs(lum[p + w] - lum[p - w]);
      if (dx > 38) {
        rowEdgeCounts[y]++;
        colEdgeCounts[x]++;
        strongEdgePixels++;
      }
      if (dy > 38 && dx < 20) {
        horizRun++;
        if (horizRun > maxRun) maxRun = horizRun;
      } else {
        horizRun = 0;
      }
      if (dx < 8 && dy < 8) rowFlatCounts[y]++;
    }
    if (maxRun >= w * 0.42) longHorizLines++;
  }

  for (let x = 1; x < w - 1; x++) {
    let vertRun = 0;
    let maxRun = 0;
    for (let y = 1; y < h - 1; y++) {
      const p = y * w + x;
      const dx = Math.abs(lum[p + 1] - lum[p - 1]);
      const dy = Math.abs(lum[p + w] - lum[p - w]);
      if (dx > 38 && dy < 20) {
        vertRun++;
        if (vertRun > maxRun) maxRun = vertRun;
      } else {
        vertRun = 0;
      }
    }
    if (maxRun >= h * 0.28) longVertLines++;
  }

  // Bandas horizontales con trazos tipo texto (alta frecuencia de transiciones horizontales)
  let textRows = 0;
  let blocks = 0;
  let inBlock = false;
  let blockGap = 0;
  let alignedStarts = 0;
  const rowStarts: number[] = [];

  for (let y = 0; y < h; y++) {
    const edgeRatio = rowEdgeCounts[y] / w;
    const isTextLikeRow = edgeRatio >= 0.08 && edgeRatio <= 0.65 && (uniformBackgroundRatio >= 0.22 || contrastBimodality >= 0.48);
    if (isTextLikeRow) {
      textRows++;
      // Encontrar primer borde en esta fila
      for (let x = 2; x < w * 0.45; x++) {
        if (Math.abs(lum[y * w + x] - lum[y * w + x - 1]) > 42) {
          rowStarts.push(x);
          break;
        }
      }
      if (!inBlock) {
        inBlock = true;
        blocks++;
      }
      blockGap = 0;
    } else if (inBlock) {
      blockGap++;
      if (blockGap >= 4) {
        inBlock = false;
      }
    }
  }

  // Alineación de párrafos (baja varianza en el margen izquierdo)
  if (rowStarts.length >= 6) {
    const mean = rowStarts.reduce((a, b) => a + b, 0) / rowStarts.length;
    const near = rowStarts.filter((v) => Math.abs(v - mean) <= w * 0.06).length;
    alignedStarts = near / rowStarts.length;
  }

  const coverageRatio = Math.min(1, textRows / h);
  const estimatedLines = Math.max(0, Math.round(textRows / 4.2));
  const estimatedBlocks = Math.min(blocks, Math.max(0, Math.round(estimatedLines / 1.5)));
  const estimatedWords = Math.round(
    estimatedLines * (uniformBackgroundRatio > 0.35 ? 6.5 : 3.2) * (coverageRatio > 0.1 ? 1.15 : 0.7)
  );
  const estimatedWordDensity = Math.min(100, Math.round(coverageRatio * 145 + (strongEdgePixels / totalPixels) * 160));

  const hasTableGrid = longHorizLines >= 3 && longVertLines >= 2;
  const hasFormStructure =
    uniformBackgroundRatio >= 0.4 &&
    longHorizLines >= 2 &&
    estimatedLines >= 4 &&
    (alignedStarts >= 0.42 || longVertLines >= 1);
  const hasDocumentStructure =
    uniformBackgroundRatio >= 0.32 &&
    contrastBimodality >= 0.45 &&
    estimatedLines >= 8 &&
    alignedStarts >= 0.4;

  // Texto incidental en fotos personales (fondo no uniforme, alta entropía, pocas líneas)
  const incidentalTextLikely =
    colorEntropy > 0.72 && uniformBackgroundRatio < 0.25 && estimatedLines < 8;

  // --- DETECCIÓN DE BARRAS DE CAPTURA DE PANTALLA ---
  let topFlatSum = 0;
  const topEnd = Math.max(2, Math.floor(h * 0.055));
  for (let y = 0; y < topEnd; y++) topFlatSum += rowFlatCounts[y] / w;
  const topFlat = topFlatSum / topEnd;

  let botFlatSum = 0;
  const botStart = Math.min(h - 2, Math.floor(h * 0.93));
  for (let y = botStart; y < h; y++) botFlatSum += rowFlatCounts[y] / w;
  const botFlat = botFlatSum / (h - botStart);

  const aspect = Math.max(origW, origH) / Math.max(1, Math.min(origW, origH));
  const hasPhoneAspectRatio = origH >= origW && aspect >= 1.65 && aspect <= 2.38;
  const hasScreenshotBars =
    (hasPhoneAspectRatio || uniformBackgroundRatio >= 0.42) &&
    topFlat >= 0.78 &&
    botFlat >= 0.74;

  // --- DETECCIÓN DE INTERFAZ DE MENSAJERÍA (burbujas izquierda/derecha) ---
  let leftBubbleRows = 0;
  let rightBubbleRows = 0;
  for (let y = Math.floor(h * 0.12); y < Math.floor(h * 0.88); y += 2) {
    let lActive = 0;
    let rActive = 0;
    for (let x = Math.floor(w * 0.05); x < Math.floor(w * 0.45); x++) {
      if (Math.abs(lum[y * w + x] - lum[Math.max(0, y - 1) * w + x]) > 14) lActive++;
    }
    for (let x = Math.floor(w * 0.55); x < Math.floor(w * 0.95); x++) {
      if (Math.abs(lum[y * w + x] - lum[Math.max(0, y - 1) * w + x]) > 14) rActive++;
    }
    if (lActive > 5 && rActive < 3) leftBubbleRows++;
    if (rActive > 5 && lActive < 3) rightBubbleRows++;
  }
  const hasMessagingUI =
    uniformBackgroundRatio >= 0.35 &&
    hasPhoneAspectRatio &&
    leftBubbleRows >= 5 &&
    rightBubbleRows >= 4;

  // --- COMPONENTE CONECTADO DE PIEL (persona relevante vs avatar) ---
  let maxBlobCells = 0;
  const visited = new Uint8Array(gw * gh);
  for (let i = 0; i < gw * gh; i++) {
    if (!skinGrid[i] || visited[i]) continue;
    const queue = [i];
    visited[i] = 1;
    let count = 0;
    while (queue.length > 0) {
      const cur = queue.pop()!;
      count++;
      const cx = cur % gw;
      const cy = Math.floor(cur / gw);
      const dirs = [
        [1, 0], [-1, 0], [0, 1], [0, -1],
      ];
      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx >= 0 && ny >= 0 && nx < gw && ny < gh) {
          const ni = ny * gw + nx;
          if (skinGrid[ni] && !visited[ni]) {
            visited[ni] = 1;
            queue.push(ni);
          }
        }
      }
    }
    if (count > maxBlobCells) maxBlobCells = count;
  }
  const skinRatio = skinCount / totalPixels;
  const largestSkinBlobRatio = maxBlobCells / (gw * gh);

  // --- FOTOGRAFÍA INCRUSTADA DENTRO DE CAPTURA ---
  // Divide en bloques 4x4 y busca una celda de alta entropía/borde suave rodeada de fondo plano
  let embeddedPhoto = false;
  if (uniformBackgroundRatio >= 0.36 && hasPhoneAspectRatio) {
    const cw = Math.floor(w / 4);
    const ch = Math.floor(h / 4);
    let photoCells = 0;
    for (let gy = 0; gy < 4; gy++) {
      for (let gx = 0; gx < 4; gx++) {
        const cellColors = new Set<number>();
        let cellSkin = 0;
        let cellTotal = 0;
        for (let y = gy * ch; y < (gy + 1) * ch; y += 2) {
          for (let x = gx * cw; x < (gx + 1) * cw; x += 2) {
            const o = (y * w + x) * 4;
            const q = ((data[o] >> 4) << 8) | ((data[o + 1] >> 4) << 4) | (data[o + 2] >> 4);
            cellColors.add(q);
            if (isSkinRgb(data[o], data[o + 1], data[o + 2])) cellSkin++;
            cellTotal++;
          }
        }
        if (cellColors.size > 48 || (cellTotal > 0 && cellSkin / cellTotal > 0.24 && cellColors.size > 22)) {
          photoCells++;
        }
      }
    }
    embeddedPhoto = photoCells >= 2;
  }

  // --- ESCENA NATURAL / PAISAJE ---
  const skyRatio = skyBlueCount / (totalPixels * 0.55);
  const foliageRatio = foliageGreenCount / totalPixels;
  const sunsetRatio = warmSunsetCount / (totalPixels * 0.65);
  const naturalSceneScore = Math.min(
    1,
    (colorEntropy > 0.58 ? 0.28 : 0) +
      (uniformBackgroundRatio < 0.25 ? 0.2 : 0) +
      (skyRatio > 0.16 ? 0.28 : 0) +
      (foliageRatio > 0.12 ? 0.28 : 0) +
      (sunsetRatio > 0.18 ? 0.22 : 0) -
      (hasDocumentStructure ? 0.45 : 0)
  );

  // --- HEURÍSTICA CONSERVADORA DE MASCOTA / ANIMAL ---
  const furRatio = furToneCount / totalPixels;
  const petLikelihood =
    !hasDocumentStructure && !hasScreenshotBars && colorEntropy > 0.62 && furRatio > 0.22 && uniformBackgroundRatio < 0.2
      ? Math.min(1, 0.45 + furRatio * 0.85)
      : 0;

  // --- DETECCIÓN HEURÍSTICA DE PATRÓN QR (alta densidad de transiciones cuadradas en región) ---
  let qrHeuristic = false;
  if (uniformBackgroundRatio >= 0.3 && contrastBimodality >= 0.65 && aspect <= 1.6) {
    let midTransitions = 0;
    const x0 = Math.floor(w * 0.25);
    const x1 = Math.floor(w * 0.75);
    const y0 = Math.floor(h * 0.25);
    const y1 = Math.floor(h * 0.75);
    for (let y = y0; y < y1; y += 2) {
      let trans = 0;
      for (let x = x0 + 1; x < x1; x++) {
        if (Math.abs(lum[y * w + x] - lum[y * w + x - 1]) > 110) trans++;
      }
      if (trans >= 14) midTransitions++;
    }
    if (midTransitions >= (y1 - y0) * 0.22) qrHeuristic = true;
  }

  // Coincidencia de palabras clave por nombre y carpeta
  const searchSource = `${folder} ${fileName}`;
  const matchedWorkKeywords = matchKeywords(searchSource, settings.workKeywords);
  const matchedImportantKeywords = matchKeywords(searchSource, settings.importantKeywords);
  const isScreenshotByNameOrFolder = isScreenshotFolderOrName(folder, fileName);

  const text: TextMetrics = {
    estimatedLines,
    estimatedBlocks,
    estimatedWordDensity,
    estimatedWords,
    coverageRatio: Number(coverageRatio.toFixed(3)),
    alignmentScore: Number(alignedStarts.toFixed(3)),
    contrastBimodality: Number(contrastBimodality.toFixed(3)),
    incidentalTextLikely,
    hasTableGrid,
    hasFormStructure,
    hasDocumentStructure,
    matchedWorkKeywords,
    matchedImportantKeywords,
  };

  const visual: VisualSignals = {
    uniformBackgroundRatio: Number(uniformBackgroundRatio.toFixed(3)),
    colorEntropy: Number(colorEntropy.toFixed(3)),
    naturalSceneScore: Number(Math.max(0, naturalSceneScore).toFixed(3)),
    skinRatio: Number(skinRatio.toFixed(3)),
    largestSkinBlobRatio: Number(largestSkinBlobRatio.toFixed(3)),
    detectedFacesCount: 0,
    faceMaxAreaRatio: largestSkinBlobRatio,
    hasOnlySmallAvatar: false,
    hasEmbeddedPhoto: embeddedPhoto,
    hasMessagingUI,
    hasScreenshotBars,
    hasPhoneAspectRatio,
    hasQrCode: qrHeuristic,
    petLikelihood: Number(petLikelihood.toFixed(3)),
    isScreenshotByNameOrFolder,
    hasFilenameHints: matchedWorkKeywords.length > 0 || matchedImportantKeywords.length > 0,
  };

  return { text, visual };
}

export interface AnalyzeFileResult {
  width: number;
  height: number;
  dHash: string;
  layoutSig: number[];
  signals: AnalysisSignals;
}

/**
 * Analiza una imagen localmente con consumo mínimo de memoria (sin subir datos).
 */
export async function analyzeImageFile(
  file: File,
  folder: string,
  settings: AppSettings
): Promise<AnalyzeFileResult> {
  const detectorsUsed = ['Canvas local', 'dHash perceptual', 'EXIF'];
  let bitmap: ImageBitmap | null = null;
  let imgEl: HTMLImageElement | null = null;
  let tempUrl: string | null = null;

  try {
    // 1. Metadatos EXIF (no bloquea si falla o no existen)
    const exif = await parseExifSafely(file);

    // 2. Decodificación adaptativa eficiente
    let source: CanvasImageSource;
    let width = 0;
    let height = 0;

    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
    } else {
      tempUrl = URL.createObjectURL(file);
      imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Archivo de imagen corrupto o formato no compatible'));
        el.src = tempUrl!;
      });
      source = imgEl;
      width = imgEl.naturalWidth;
      height = imgEl.naturalHeight;
    }

    if (width <= 0 || height <= 0) {
      throw new Error('Dimensiones inválidas');
    }

    // 3. Hash perceptual + firma estructural
    const { dHash, layoutSig } = computeDHashAndLayout(source, width, height);

    // 4. Análisis visual y textual local
    const { text, visual } = analyzeCanvasPixels(source, width, height, folder, file.name, settings);

    // 5. Detección nativa de rostros cuando está disponible en el navegador (Android Chrome)
    const w = window as unknown as {
      FaceDetector?: new (opts?: { maxDetectedFaces?: number; fastMode?: boolean }) => NativeFaceDetector;
      BarcodeDetector?: new (opts?: { formats?: string[] }) => NativeBarcodeDetector;
    };

    if (typeof w.FaceDetector === 'function') {
      try {
        const fd = new w.FaceDetector({ maxDetectedFaces: 8, fastMode: true });
        const faces = await fd.detect(source);
        detectorsUsed.push('FaceDetector nativo');
        if (faces.length > 0) {
          const totalArea = width * height;
          let maxRatio = 0;
          for (const f of faces) {
            const area = f.boundingBox.width * f.boundingBox.height;
            maxRatio = Math.max(maxRatio, area / totalArea);
          }
          visual.detectedFacesCount = faces.length;
          visual.faceMaxAreaRatio = Number(maxRatio.toFixed(4));
          // Avatar pequeño típico en capturas de chat (< 1.5% del área total)
          visual.hasOnlySmallAvatar = visual.hasMessagingUI && faces.length <= 2 && maxRatio < 0.015;
        }
      } catch {
        // Silencioso: se usa fallback de análisis de piel local
      }
    }

    // 6. Detección nativa de códigos QR cuando está disponible
    if (typeof w.BarcodeDetector === 'function') {
      try {
        const bd = new w.BarcodeDetector({ formats: ['qr_code', 'pdf417', 'aztec'] });
        const codes = await bd.detect(source);
        detectorsUsed.push('BarcodeDetector nativo');
        if (codes.length > 0) {
          visual.hasQrCode = true;
        }
      } catch {
        // Silencioso: se mantiene heurística QR local
      }
    }

    return {
      width,
      height,
      dHash,
      layoutSig,
      signals: {
        exif,
        text,
        visual,
        detectorsUsed,
      },
    };
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
    if (tempUrl) {
      URL.revokeObjectURL(tempUrl);
    }
  }
}

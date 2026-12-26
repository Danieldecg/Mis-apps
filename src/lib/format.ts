import { DeviceCapabilities, FolderProtectionLevel } from '../types';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const k = 1024;
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const value = bytes / Math.pow(k, i);
  return `${value >= 100 || i === 0 ? value.toFixed(0) : value.toFixed(1).replace('.', ',')} ${units[i]}`;
}

export function formatDateEs(timestamp: number): string {
  if (!timestamp) return 'Sin fecha';
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(timestamp));
}

export function formatDateTimeEs(timestamp: number): string {
  if (!timestamp) return 'Nunca';
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

export function formatMonthYearEs(timestamp: number): string {
  if (!timestamp) return 'Sin fecha';
  const str = new Intl.DateTimeFormat('es-ES', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(timestamp));
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function formatDurationEs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return 'Calculando…';
  const totalSec = Math.max(1, Math.round(ms / 1000));
  if (totalSec < 60) return `${totalSec} s`;
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return sec > 0 ? `${min} min ${sec} s` : `${min} min`;
}

export function getFolderProtectionDefault(folderName: string): FolderProtectionLevel {
  const lower = folderName.toLowerCase();
  if (
    lower.includes('dcim/camera') ||
    lower === 'camera' ||
    lower.endsWith('/camera') ||
    lower.includes('mis fotos') ||
    lower.includes('familia') ||
    lower.includes('viajes') ||
    lower.includes('favorit')
  ) {
    return 'reinforced';
  }
  if (
    lower.includes('whatsapp images/sent') ||
    lower.includes('whatsapp sent') ||
    lower.includes('sent') ||
    lower.includes('screenshot') ||
    lower.includes('captura') ||
    lower.includes('download') ||
    lower.includes('descarga')
  ) {
    return 'normal';
  }
  if (
    lower.includes('whatsapp') ||
    lower.includes('telegram') ||
    lower.includes('messenger') ||
    lower.includes('signal')
  ) {
    return 'conservative';
  }
  if (lower.includes('pictures') || lower.includes('imagenes') || lower.includes('dcim')) {
    return 'conservative';
  }
  return 'normal';
}

export function isMessagingFolder(folderName: string): boolean {
  const lower = folderName.toLowerCase();
  return (
    lower.includes('whatsapp') ||
    lower.includes('telegram') ||
    lower.includes('messenger') ||
    lower.includes('signal') ||
    lower.includes('viber')
  );
}

export function isCameraFolder(folderName: string): boolean {
  const lower = folderName.toLowerCase();
  return lower.includes('dcim/camera') || lower === 'camera' || lower.endsWith('/camera');
}

export function isScreenshotFolderOrName(folderName: string, fileName: string): boolean {
  const f = folderName.toLowerCase();
  const n = fileName.toLowerCase();
  return (
    f.includes('screenshot') ||
    f.includes('captura') ||
    f.includes('pantallazo') ||
    n.includes('screenshot') ||
    n.includes('captura') ||
    n.includes('screen_shot') ||
    n.includes('pantallazo') ||
    n.startsWith('scr_')
  );
}

export function detectDeviceCapabilities(): DeviceCapabilities {
  const w = window as unknown as Record<string, unknown>;
  const nav = navigator as Navigator & { getBattery?: () => Promise<{ charging: boolean }> };
  return {
    hasFileSystemAccess: typeof w.showDirectoryPicker === 'function',
    hasNativeFaceDetector: typeof w.FaceDetector === 'function',
    hasNativeBarcodeDetector: typeof w.BarcodeDetector === 'function',
    hasBatteryApi: typeof nav.getBattery === 'function',
    hasSubtleCrypto: typeof crypto !== 'undefined' && !!crypto.subtle,
  };
}

export function hammingDistanceHex(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return 64;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x > 0) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

export function cosineSimilarity(a?: number[], b?: number[]): number {
  if (!a || !b || a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / Math.sqrt(na * nb);
}

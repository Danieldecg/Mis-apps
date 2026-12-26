import {
  Camera,
  CheckCircle2,
  Download,
  FileWarning,
  Folder,
  Heart,
  Image as ImageIcon,
  MessageSquare,
  MonitorSmartphone,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { formatBytes } from '../lib/format';

export function FolderTypeIcon({
  folderName,
  size = 'md',
}: {
  folderName: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const lower = folderName.toLowerCase();
  const boxCls =
    size === 'sm'
      ? 'w-8 h-8 rounded-lg'
      : size === 'lg'
        ? 'w-12 h-12 rounded-2xl'
        : 'w-10 h-10 rounded-xl';
  const iconCls = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';

  if (lower.includes('camera') || lower.includes('dcim')) {
    return (
      <span
        className={`${boxCls} inline-flex items-center justify-center shrink-0 bg-teal-100/90 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300`}
        aria-hidden="true"
      >
        <Camera className={iconCls} />
      </span>
    );
  }
  if (lower.includes('screenshot') || lower.includes('captura') || lower.includes('pantallazo')) {
    return (
      <span
        className={`${boxCls} inline-flex items-center justify-center shrink-0 bg-rose-100/90 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300`}
        aria-hidden="true"
      >
        <MonitorSmartphone className={iconCls} />
      </span>
    );
  }
  if (
    lower.includes('whatsapp') ||
    lower.includes('telegram') ||
    lower.includes('messenger') ||
    lower.includes('signal')
  ) {
    return (
      <span
        className={`${boxCls} inline-flex items-center justify-center shrink-0 bg-emerald-100/90 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300`}
        aria-hidden="true"
      >
        <MessageSquare className={iconCls} />
      </span>
    );
  }
  if (lower.includes('download') || lower.includes('descarga')) {
    return (
      <span
        className={`${boxCls} inline-flex items-center justify-center shrink-0 bg-sky-100/90 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300`}
        aria-hidden="true"
      >
        <Download className={iconCls} />
      </span>
    );
  }
  if (lower.includes('favorit') || lower.includes('familia') || lower.includes('viaje')) {
    return (
      <span
        className={`${boxCls} inline-flex items-center justify-center shrink-0 bg-amber-100/90 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300`}
        aria-hidden="true"
      >
        <Heart className={iconCls} />
      </span>
    );
  }
  if (lower.includes('picture') || lower.includes('imagen')) {
    return (
      <span
        className={`${boxCls} inline-flex items-center justify-center shrink-0 bg-indigo-100/90 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300`}
        aria-hidden="true"
      >
        <ImageIcon className={iconCls} />
      </span>
    );
  }
  return (
    <span
      className={`${boxCls} inline-flex items-center justify-center shrink-0 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300`}
      aria-hidden="true"
    >
      <Folder className={iconCls} />
    </span>
  );
}

interface StorageDonutGaugeProps {
  totalBytes: number;
  recoverableBytes: number;
  protectedBytes: number;
  reviewBytes: number;
}

export function StorageDonutGauge({
  totalBytes,
  recoverableBytes,
  protectedBytes,
  reviewBytes,
}: StorageDonutGaugeProps) {
  const safeTotal = Math.max(1, totalBytes);
  const keepBytes = Math.max(0, totalBytes - recoverableBytes - protectedBytes - reviewBytes);

  const radius = 58;
  const stroke = 14;
  const size = 148;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;

  const segments = [
    { key: 'rec', value: recoverableBytes, color: '#E11D48', label: 'Recuperable' },
    { key: 'rev', value: reviewBytes, color: '#D97706', label: 'Revisión' },
    { key: 'pro', value: protectedBytes, color: '#0F766E', label: 'Protegidas' },
    { key: 'keep', value: keepBytes, color: '#64748B', label: 'Conservar' },
  ].filter((s) => s.value > 0);

  let cumulativeOffset = 0;
  const recoverablePct = totalBytes > 0 ? Math.round((recoverableBytes / totalBytes) * 100) : 0;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="text-slate-200 dark:text-slate-800"
        />
        {segments.map((seg) => {
          const frac = seg.value / safeTotal;
          const dashLen = frac * circumference;
          const dashOffset = -cumulativeOffset;
          cumulativeOffset += dashLen;
          return (
            <circle
              key={seg.key}
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={stroke}
              strokeDasharray={`${Math.max(0, dashLen)} ${circumference}`}
              strokeDashoffset={dashOffset}
              strokeLinecap="butt"
              className="transition-all duration-300"
            />
          );
        })}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
        <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 leading-none">
          {recoverablePct}%
        </span>
        <span className="mt-1 text-[10px] font-medium text-slate-500 dark:text-slate-400 leading-tight">
          recuperable
        </span>
      </div>
    </div>
  );
}

interface CategoryStackedBarProps {
  candidateCount: number;
  reviewCount: number;
  protectedCount: number;
  keepCount: number;
  totalBytes: number;
  recoverableBytes: number;
}

export function CategoryStackedBar({
  candidateCount,
  reviewCount,
  protectedCount,
  keepCount,
  totalBytes,
  recoverableBytes,
}: CategoryStackedBarProps) {
  const total = Math.max(1, candidateCount + reviewCount + protectedCount + keepCount);
  const pct = (n: number) => `${Math.max(n > 0 ? 2 : 0, (n / total) * 100)}%`;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
        <span className="font-medium text-slate-800 dark:text-slate-200">
          Distribución visual de tu galería
        </span>
        <span className="font-mono tabular-nums">
          {formatBytes(recoverableBytes)} de {formatBytes(totalBytes)}
        </span>
      </div>

      <div className="h-3.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex gap-0.5 p-0.5">
        {candidateCount > 0 && (
          <div
            className="h-full bg-rose-600 dark:bg-rose-500 first:rounded-l-full last:rounded-r-full transition-all duration-300"
            style={{ width: pct(candidateCount) }}
            title={`Candidatas: ${candidateCount}`}
          />
        )}
        {reviewCount > 0 && (
          <div
            className="h-full bg-amber-500 dark:bg-amber-400 first:rounded-l-full last:rounded-r-full transition-all duration-300"
            style={{ width: pct(reviewCount) }}
            title={`Revisión: ${reviewCount}`}
          />
        )}
        {protectedCount > 0 && (
          <div
            className="h-full bg-teal-600 dark:bg-teal-400 first:rounded-l-full last:rounded-r-full transition-all duration-300"
            style={{ width: pct(protectedCount) }}
            title={`Protegidas: ${protectedCount}`}
          />
        )}
        {keepCount > 0 && (
          <div
            className="h-full bg-slate-400 dark:bg-slate-600 first:rounded-l-full last:rounded-r-full transition-all duration-300"
            style={{ width: pct(keepCount) }}
            title={`Conservar: ${keepCount}`}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <Trash2 className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
          Candidatas: <strong className="text-slate-900 dark:text-slate-100">{candidateCount}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <FileWarning className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          Revisión: <strong className="text-slate-900 dark:text-slate-100">{reviewCount}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <ShieldCheck className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
          Protegidas: <strong className="text-slate-900 dark:text-slate-100">{protectedCount}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <CheckCircle2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          Conservar: <strong className="text-slate-900 dark:text-slate-100">{keepCount}</strong>
        </span>
      </div>
    </div>
  );
}

interface ScoreMeterBarProps {
  score: number;
  threshold: number;
}

export function ScoreMeterBar({ score, threshold }: ScoreMeterBarProps) {
  const clamped = Math.max(0, Math.min(100, score));
  const colorClass =
    clamped >= threshold
      ? 'bg-rose-500'
      : clamped >= 30
        ? 'bg-amber-400'
        : 'bg-teal-400';

  return (
    <div className="space-y-1.5">
      <div className="relative h-2.5 w-full rounded-full bg-slate-700/80 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${colorClass}`}
          style={{ width: `${clamped}%` }}
        />
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-white/90"
          style={{ left: `${threshold}%` }}
          title={`Umbral actual: ${threshold}`}
        />
      </div>
      <div className="flex justify-between text-[10px] font-mono tabular-nums text-slate-400">
        <span>0 · Personal</span>
        <span>Umbral: {threshold}</span>
        <span>100 · Trabajo</span>
      </div>
    </div>
  );
}

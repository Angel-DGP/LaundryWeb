import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { focusRing } from '../../shared/ui/controls';

// Piezas visuales comunes del dashboard: superficie, estados y barras.

export function DashboardSection({
  title,
  description,
  action,
  children,
  className = '',
}: {
  title: string;
  description?: string;
  action?: { label: string; to: string } | null;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={`col-span-12 flex h-full flex-col rounded-xl border border-line bg-white p-5 sm:p-6 ${className}`}
    >
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold tracking-tight text-ink">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] text-subtle">{description}</p>}
        </div>
        {action && (
          <Link
            to={action.to}
            className={`shrink-0 rounded-md px-1 text-[13px] font-semibold text-primary hover:underline ${focusRing}`}
          >
            {action.label}
          </Link>
        )}
      </header>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}

export const ChartEmptyState = ({ children }: { children: React.ReactNode }) => (
  <p className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-line px-4 py-8 text-center text-[13px] text-subtle">
    {children}
  </p>
);

/** Error de una sección. Si hay datos anteriores, se muestran debajo como desactualizados. */
export function SectionError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-rose-200 bg-rose-50/60 px-4 py-8 text-center"
    >
      <AlertTriangle className="h-5 w-5 text-rose-600" aria-hidden />
      <p className="max-w-xs text-[13px] text-rose-800">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-50 ${focusRing}`}
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden />
        Reintentar
      </button>
    </div>
  );
}

const pulse = 'animate-pulse motion-reduce:animate-none rounded bg-slate-100';

/** Bloques grises con la forma del contenido final: evita saltos al cargar. */
export const Skeleton = ({ className = '' }: { className?: string }) => (
  <div className={`${pulse} ${className}`} aria-hidden />
);

export function SectionSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-4" role="status" aria-label="Cargando">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-3.5 w-2/5" />
          <Skeleton className="h-2.5 w-full" />
        </div>
      ))}
    </div>
  );
}

export const UTILIZATION_COLORS = {
  normal: 'bg-primary',
  high: 'bg-amber-500',
  over: 'bg-rose-600',
} as const;

/** Barra de progreso simple. El valor también se dice con texto: el color no es el único canal. */
export function UtilizationBar({
  percent,
  tone = 'normal',
  label,
}: {
  percent: number;
  tone?: keyof typeof UTILIZATION_COLORS;
  label: string;
}) {
  const width = Math.max(0, Math.min(100, percent));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(100, Math.max(0, percent))}
      aria-valuetext={`${percent}%`}
      className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
    >
      <div className={`h-full rounded-full ${UTILIZATION_COLORS[tone]}`} style={{ width: `${width}%` }} />
    </div>
  );
}

export function ChartLegend({
  items,
}: {
  items: { label: string; color: string; value?: number; pressed?: boolean; onToggle?: () => void }[];
}) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-slate-600">
      {items.map((item) => {
        const content = (
          <>
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: item.color, opacity: item.pressed === false ? 0.3 : 1 }}
              aria-hidden
            />
            <span className={item.pressed === false ? 'text-subtle line-through' : ''}>{item.label}</span>
            {item.value !== undefined && (
              <strong className="font-semibold tabular-nums text-ink">{item.value}</strong>
            )}
          </>
        );
        return (
          <li key={item.label}>
            {item.onToggle ? (
              <button
                type="button"
                aria-pressed={item.pressed !== false}
                onClick={item.onToggle}
                className={`inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 hover:bg-slate-50 ${focusRing}`}
              >
                {content}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5">{content}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

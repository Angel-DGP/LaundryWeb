import { AlertTriangle, CheckCircle2, ChevronRight, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { focusRing } from '../../shared/ui/controls';
import type { AttentionItem } from './dashboardModel';
import { Skeleton } from './DashboardShared';

const DOT: Record<AttentionItem['tone'], string> = {
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  sky: 'bg-sky-500',
};

export type AlertsStatus = 'loading' | 'ready' | 'partial' | 'error';

/**
 * Casos que necesitan al operador. Sin casos, una franja discreta; con casos, una lista corta
 * con acceso directo a su módulo. Solo confirma "Todo al día" si todas las fuentes respondieron.
 */
export function OperationalAlerts({
  items,
  status,
  unavailable,
  onRetry,
}: {
  items: AttentionItem[];
  status: AlertsStatus;
  /** Fuentes que no respondieron, para explicarlo al usuario. */
  unavailable: string[];
  onRetry: () => void;
}) {
  if (status === 'loading')
    return (
      <div className="rounded-xl border border-line bg-white px-5 py-4" role="status" aria-label="Cargando alertas">
        <Skeleton className="h-4 w-48" />
      </div>
    );

  const warning =
    unavailable.length > 0 ? (
      <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-amber-800">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
        <span>No se pudo consultar: {unavailable.join(', ')}.</span>
        <button
          type="button"
          onClick={onRetry}
          className={`inline-flex items-center gap-1 rounded-md font-semibold underline-offset-2 hover:underline ${focusRing}`}
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          Reintentar
        </button>
      </div>
    ) : null;

  if (!items.length) {
    if (status === 'ready')
      return (
        <div className="flex items-center gap-3 rounded-xl border border-line bg-white px-5 py-3.5">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden />
          <p className="text-[13px] text-slate-600">
            <strong className="font-semibold text-ink">Todo al día.</strong> No existen casos que requieran
            intervención.
          </p>
        </div>
      );
    // Algo no respondió: no se afirma que todo esté bien.
    return <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-5 py-3.5">{warning}</div>;
  }

  return (
    <section aria-label="Atención requerida" className="rounded-xl border border-line bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5 sm:px-6">
        <h2 className="text-base font-bold tracking-tight text-ink">Atención requerida</h2>
        <span className="text-[13px] text-subtle tabular-nums">
          {items.reduce((n, i) => n + i.count, 0)} pendientes
        </span>
      </div>
      <ul className="divide-y divide-line">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              to={item.path}
              className={`group flex items-center gap-3 px-5 py-3 transition-colors hover:bg-slate-50 sm:px-6 ${focusRing}`}
            >
              <span className={`size-2 shrink-0 rounded-full ${DOT[item.tone]}`} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-ink">
                  {item.title} <span className="font-normal text-subtle">({item.count})</span>
                </span>
                <span className="block truncate text-[13px] text-subtle">{item.detail}</span>
              </span>
              <span className="flex shrink-0 items-center gap-0.5 text-[13px] font-semibold text-primary">
                {item.action}
                <ChevronRight className="h-4 w-4" aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {warning && <div className="border-t border-line px-5 py-3 sm:px-6">{warning}</div>}
    </section>
  );
}

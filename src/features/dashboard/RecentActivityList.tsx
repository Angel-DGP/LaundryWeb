import { Link } from 'react-router-dom';
import { focusRing } from '../../shared/ui/controls';
import type { ReportLive } from '../../services/api/reportsApi';
import { actorLabel, eventTime, orderLabel } from './dashboardModel';
import { ChartEmptyState, DashboardSection, SectionError, SectionSkeleton } from './DashboardShared';
import type { Source } from './useDashboardData';

export function RecentActivityList({
  live,
  onRetry,
}: {
  live: Source<ReportLive>;
  onRetry: () => void;
}) {
  const data = live.data;

  return (
    <DashboardSection
      title="Actividad reciente"
      description="Últimos movimientos de las solicitudes"
      className="xl:col-span-12"
    >
      {live.loading && !data ? (
        <SectionSkeleton rows={4} />
      ) : !data ? (
        <SectionError message={live.error ?? 'No se pudo cargar la actividad.'} onRetry={onRetry} />
      ) : data.recent.length === 0 ? (
        <ChartEmptyState>No hay eventos operativos recientes registrados.</ChartEmptyState>
      ) : (
        <>
          {live.error && (
            <p role="alert" className="mb-3 text-xs text-amber-800">
              Datos desactualizados: {live.error}
            </p>
          )}
          <ol className="divide-y divide-line">
            {data.recent.map((event) => (
              <li key={event.id}>
                <Link
                  to={`/operations/orders/${event.orderId}`}
                  className={`flex items-start gap-3 py-3 first:pt-0 last:pb-0 hover:bg-slate-50/70 ${focusRing}`}
                >
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary/60" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{event.title}</span>
                    <span className="block truncate text-[13px] text-subtle">
                      {orderLabel(event.orderNumber)} · {event.facilityName} · {actorLabel(event)}
                    </span>
                  </span>
                  <time dateTime={event.at} className="shrink-0 text-[13px] tabular-nums text-subtle">
                    {eventTime(event.at, data.timezone)}
                  </time>
                </Link>
              </li>
            ))}
          </ol>
        </>
      )}
    </DashboardSection>
  );
}

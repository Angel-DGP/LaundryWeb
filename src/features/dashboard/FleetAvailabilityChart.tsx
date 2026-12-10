import type { ReportLive } from '../../services/api/reportsApi';
import { fleetModel } from './dashboardModel';
import { ChartEmptyState, DashboardSection, SectionError, SectionSkeleton } from './DashboardShared';
import type { Source } from './useDashboardData';

const plural = (n: number) => `${n} ${n === 1 ? 'conductor' : 'conductores'}`;

export function FleetAvailabilityChart({
  live,
  onRetry,
}: {
  live: Source<ReportLive>;
  onRetry: () => void;
}) {
  const data = live.data;
  const fleet = data ? fleetModel(data.fleet) : null;
  const summary = fleet
    ? fleet.segments.map((s) => `${s.count} ${s.label.toLowerCase()}`).join(', ')
    : '';

  return (
    <DashboardSection
      title="Disponibilidad de flota"
      description="Estado de los conductores según el servidor"
      action={{ label: 'Ver flota', to: '/logistics/drivers' }}
      className="lg:col-span-6"
    >
      {live.loading && !data ? (
        <SectionSkeleton rows={2} />
      ) : !fleet ? (
        <SectionError message={live.error ?? 'No se pudo cargar la flota.'} onRetry={onRetry} />
      ) : fleet.total === 0 ? (
        <ChartEmptyState>No hay conductores registrados en este alcance.</ChartEmptyState>
      ) : (
        <div className="flex flex-1 flex-col gap-4">
          {live.error && (
            <p role="alert" className="text-xs text-amber-800">
              Datos desactualizados: {live.error}
            </p>
          )}
          <p className="text-sm text-slate-600">
            <strong className="text-2xl font-bold tabular-nums text-ink">{fleet.total}</strong>{' '}
            {fleet.total === 1 ? 'conductor registrado' : 'conductores registrados'}
            <span className="text-subtle"> · {fleet.connected} conectados</span>
          </p>
          <div
            role="img"
            aria-label={`${plural(fleet.total)}: ${summary}`}
            className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100"
          >
            {fleet.segments
              .filter((s) => s.count > 0)
              .map((s) => (
                <div
                  key={s.id}
                  className="h-full first:rounded-l-full last:rounded-r-full"
                  style={{ width: `${(s.count / fleet.total) * 100}%`, backgroundColor: s.color }}
                />
              ))}
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5">
            {fleet.segments.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 text-[13px]">
                <dt className="flex items-center gap-2 text-slate-600">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} aria-hidden />
                  {s.label}
                </dt>
                <dd className="text-base font-semibold tabular-nums text-ink">{s.count}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </DashboardSection>
  );
}

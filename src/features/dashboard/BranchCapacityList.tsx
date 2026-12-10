import type { ReportLive } from '../../services/api/reportsApi';
import { capacityRows, kg } from './dashboardModel';
import {
  ChartEmptyState,
  DashboardSection,
  SectionError,
  SectionSkeleton,
  UtilizationBar,
} from './DashboardShared';
import type { Source } from './useDashboardData';

// Con muchas sedes se muestran las más cargadas; el resto vive en la gestión de sedes.
const VISIBLE = 5;

export function BranchCapacityList({
  live,
  onRetry,
}: {
  live: Source<ReportLive>;
  onRetry: () => void;
}) {
  const data = live.data;
  const rows = data ? capacityRows(data.facilities) : null;
  const shown = rows?.slice(0, VISIBLE) ?? [];

  return (
    <DashboardSection
      title="Capacidad de sedes"
      description="Kilos recibidos hoy respecto a la capacidad diaria"
      action={{ label: 'Ver sedes', to: '/logistics/facilities' }}
      className="lg:col-span-6"
    >
      {live.loading && !data ? (
        <SectionSkeleton rows={3} />
      ) : !rows ? (
        <SectionError message={live.error ?? 'No se pudo cargar la capacidad.'} onRetry={onRetry} />
      ) : rows.length === 0 ? (
        <ChartEmptyState>No hay sedes disponibles o configuradas.</ChartEmptyState>
      ) : (
        <div className="flex flex-1 flex-col">
          {live.error && (
            <p role="alert" className="mb-3 text-xs text-amber-800">
              Datos desactualizados: {live.error}
            </p>
          )}
          <ul className="divide-y divide-line">
            {shown.map((row) => (
              <li key={row.facilityId} className="py-3.5 first:pt-0 last:pb-0">
                <div className="mb-1.5 flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-sm font-semibold text-ink">
                    {row.name}
                    {!row.active && <span className="ml-2 text-xs font-normal text-amber-700">En mantenimiento</span>}
                  </span>
                  <span className="shrink-0 text-sm tabular-nums text-slate-600">
                    {row.capacityKg === null ? (
                      <>
                        <strong className="text-ink">{kg(row.receivedKg)}</strong> recibidos
                      </>
                    ) : (
                      <>
                        <strong className="text-ink">{kg(row.receivedKg)}</strong> / {kg(row.capacityKg)}
                      </>
                    )}
                  </span>
                </div>
                {row.percent !== null && (
                  <UtilizationBar percent={row.percent} tone={row.tone} label={`Uso de ${row.name}`} />
                )}
                <p className="mt-1.5 text-[13px] text-subtle">
                  {row.percent === null
                    ? 'Capacidad diaria sin configurar'
                    : row.remainingKg! >= 0
                      ? `${row.percent}% utilizado · ${kg(row.remainingKg!)} disponibles`
                      : `${row.percent}% utilizado · ${kg(-row.remainingKg!)} sobre la capacidad`}
                  {row.unweighedOrders > 0 &&
                    ` · ${row.unweighedOrders} ${row.unweighedOrders === 1 ? 'solicitud sin pesar' : 'solicitudes sin pesar'}`}
                </p>
              </li>
            ))}
          </ul>
          {rows.length > shown.length && (
            <p className="mt-3 text-[13px] text-subtle">
              Y {rows.length - shown.length} {rows.length - shown.length === 1 ? 'sede más' : 'sedes más'} en la
              gestión de sedes.
            </p>
          )}
        </div>
      )}
    </DashboardSection>
  );
}

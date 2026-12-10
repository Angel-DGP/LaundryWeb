import React from 'react';
import type { ReportSummary } from '../../services/api/reportsApi';
import { slaCompliance, requestsToday } from './dashboardModel';
import { Skeleton } from './DashboardShared';
import type { Source } from './useDashboardData';

interface Cell {
  label: string;
  value: React.ReactNode;
  hint: string;
}

function SummaryCell({ label, value, hint }: Cell) {
  return (
    <div className="px-5 py-4 sm:px-6">
      <dt className="text-sm font-medium text-slate-600">{label}</dt>
      <dd className="mt-1 text-3xl font-bold tabular-nums leading-tight text-ink">{value}</dd>
      <p className="mt-0.5 text-[13px] text-subtle">{hint}</p>
    </div>
  );
}

const Loading = () => <Skeleton className="mt-1 h-8 w-16" />;

/**
 * Tres indicadores en un solo contenedor. Un dato que no se pudo consultar se muestra con
 * un guion y su motivo: nunca como cero ni como un estado positivo.
 */
export function OperationalSummary({
  summary,
  attention,
}: {
  summary: Source<ReportSummary>;
  /** Total de casos por atender; null mientras alguna fuente no responde. */
  attention: { total: number | null; loading: boolean; partial: boolean };
}) {
  const data = summary.data;
  const unavailable = !data && !summary.loading;
  const sla = data ? slaCompliance(data.punctuality) : null;

  const cells: Cell[] = [
    {
      label: 'Solicitudes del día',
      value: summary.loading && !data ? <Loading /> : data ? requestsToday(data) : '—',
      hint: data ? 'Registradas hoy' : unavailable ? 'No disponible' : 'Consultando',
    },
    {
      label: 'Cumplimiento SLA',
      value: summary.loading && !data ? <Loading /> : sla?.rate != null ? `${sla.rate}%` : '—',
      hint: !data
        ? unavailable
          ? 'No disponible'
          : 'Consultando'
        : sla && sla.rate !== null
          ? `Franja cumplida · ${sla.measured} servicios en 30 días`
          : 'Sin servicios con franja en los últimos 30 días',
    },
    {
      label: 'Atención requerida',
      value: attention.loading ? <Loading /> : attention.total === null ? '—' : attention.total,
      hint: attention.loading
        ? 'Consultando'
        : attention.total === null
          ? 'No se pudo verificar'
          : attention.partial
            ? 'Incompleto: una fuente no respondió'
            : attention.total === 0
            ? 'Sin casos pendientes'
            : 'Casos que requieren intervención',
    },
  ];

  return (
    <section aria-label="Resumen operativo" className="rounded-xl border border-line bg-white">
      <h2 className="sr-only">Resumen operativo</h2>
      <dl className="grid grid-cols-1 divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {cells.map((cell) => (
          <SummaryCell key={cell.label} {...cell} />
        ))}
      </dl>
    </section>
  );
}

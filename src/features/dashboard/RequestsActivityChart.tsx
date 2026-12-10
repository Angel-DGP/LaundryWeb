import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AnimatedPillTabs } from '../../components/ui/AnimatedPillTabs';
import type { ReportSummary } from '../../services/api/reportsApi';
import {
  ACTIVITY_PERIOD_LABELS,
  activitySeries,
  hasActivity,
  type ActivityPeriod,
} from './dashboardModel';
import {
  ChartEmptyState,
  ChartLegend,
  DashboardSection,
  SectionError,
  Skeleton,
} from './DashboardShared';
import type { Source } from './useDashboardData';

const SERIES = [
  { key: 'created', label: 'Solicitudes recibidas', color: '#0F4C81' },
  { key: 'delivered', label: 'Solicitudes finalizadas', color: '#55A88B' },
] as const;
type SeriesKey = (typeof SERIES)[number]['key'];

function ActivityTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { dataKey?: string; value?: number; payload?: { title: string } }[];
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-semibold capitalize text-ink">{payload[0].payload?.title}</p>
      {payload.map((entry) => {
        const serie = SERIES.find((s) => s.key === entry.dataKey);
        if (!serie) return null;
        return (
          <p key={serie.key} className="flex items-center justify-between gap-4 tabular-nums text-slate-600">
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ backgroundColor: serie.color }} aria-hidden />
              {serie.label}
            </span>
            <strong className="text-ink">{entry.value ?? 0}</strong>
          </p>
        );
      })}
    </div>
  );
}

export function RequestsActivityChart({
  summary,
  onRetry,
}: {
  summary: Source<ReportSummary>;
  onRetry: () => void;
}) {
  const [period, setPeriod] = useState<ActivityPeriod>('7');
  const [hidden, setHidden] = useState<Set<SeriesKey>>(new Set());
  const data = summary.data;
  const series = useMemo(() => (data ? activitySeries(data.orders.daily, period) : []), [data, period]);

  const toggle = (key: SeriesKey) =>
    setHidden((prev) => {
      const next = new Set(prev);
      // Siempre queda al menos una serie visible.
      if (next.has(key)) next.delete(key);
      else if (next.size < SERIES.length - 1) next.add(key);
      return next;
    });

  const total = (key: SeriesKey) => series.reduce((n, d) => n + d[key], 0);

  return (
    <DashboardSection
      title="Actividad de solicitudes"
      description="Recibidas y finalizadas por día"
      className="xl:col-span-7"
    >
      {summary.loading && !data ? (
        <Skeleton className="h-64 w-full" />
      ) : !data ? (
        <SectionError message={summary.error ?? 'No se pudo cargar la actividad.'} onRetry={onRetry} />
      ) : (
        <div className="flex flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <AnimatedPillTabs
              items={(['7', '30'] as ActivityPeriod[]).map((id) => ({ id, label: ACTIVITY_PERIOD_LABELS[id] }))}
              value={period}
              onChange={setPeriod}
              layoutId="dashboard-activity-period"
              ariaLabel="Período de la gráfica"
              size="sm"
            />
            {summary.error && (
              <p role="alert" className="text-xs text-amber-800">
                Datos desactualizados: {summary.error}
              </p>
            )}
          </div>

          {!hasActivity(series) ? (
            <ChartEmptyState>No hay información para el período seleccionado.</ChartEmptyState>
          ) : (
            <>
              <div className="h-64 w-full" role="img" aria-label={`Solicitudes recibidas y finalizadas, ${ACTIVITY_PERIOD_LABELS[period].toLowerCase()}`}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={series} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
                    <CartesianGrid vertical={false} stroke="#E5EAF0" />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 12, fill: '#6B7280' }}
                      interval="preserveStartEnd"
                      minTickGap={16}
                    />
                    <YAxis
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 12, fill: '#6B7280' }}
                    />
                    <Tooltip content={<ActivityTooltip />} cursor={{ stroke: '#CBD5E1' }} />
                    {SERIES.filter((s) => !hidden.has(s.key)).map((s) => (
                      <Line
                        key={s.key}
                        type="monotone"
                        dataKey={s.key}
                        name={s.label}
                        stroke={s.color}
                        strokeWidth={2}
                        dot={series.length <= 8}
                        activeDot={{ r: 4 }}
                        isAnimationActive={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <ChartLegend
                items={SERIES.map((s) => ({
                  label: s.label,
                  color: s.color,
                  value: total(s.key),
                  pressed: !hidden.has(s.key),
                  onToggle: () => toggle(s.key),
                }))}
              />
              {/* Misma información para quien no puede interpretar la gráfica. */}
              <table className="sr-only">
                <caption>Solicitudes por día, {ACTIVITY_PERIOD_LABELS[period].toLowerCase()}</caption>
                <thead>
                  <tr>
                    <th>Día</th>
                    <th>Recibidas</th>
                    <th>Finalizadas</th>
                  </tr>
                </thead>
                <tbody>
                  {series.map((d) => (
                    <tr key={d.title}>
                      <td>{d.title}</td>
                      <td>{d.created}</td>
                      <td>{d.delivered}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      )}
    </DashboardSection>
  );
}

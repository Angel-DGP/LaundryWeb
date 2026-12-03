import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ReportPunctuality, ReportSummary } from '../../services/api/reportsApi';
import {
  MODE_SHORT_LABELS,
  SEVERITY_LABELS,
  STAGE_LABELS,
  STAGE_ORDER,
  chartSeries,
  hours,
  money,
  onTimeRate,
  pct,
} from './reportModel';

// Contenido de cada pestaña de Reportes. Todo sale del resumen calculado por el servidor.

type Props = { report: ReportSummary };

function Card({
  title,
  description,
  children,
  aside,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <section className="fintech-card space-y-4 p-6" aria-label={title}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold tracking-tight text-ink">{title}</h3>
          {description && <p className="mt-0.5 text-xs text-subtle">{description}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-4 py-3">
      <p className="text-xs font-semibold text-slate-600">{label}</p>
      <p className="mt-1 text-lg font-bold tabular-nums text-ink">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-subtle">{hint}</p>}
    </div>
  );
}

function BarRow({
  label,
  count,
  total,
  color,
  display,
}: {
  label: string;
  count: number;
  total: number;
  color: string;
  display?: string;
}) {
  const share = pct(count, total);
  return (
    <div>
      <div className="mb-1.5 flex justify-between gap-3 text-xs">
        <span className="font-semibold text-slate-700">{label}</span>
        <span className="font-mono tabular-nums text-slate-500">
          <strong className="text-ink">{display ?? count}</strong> ({share}%)
        </span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden>
        <div className={`h-full rounded-full ${color}`} style={{ width: `${share}%` }} />
      </div>
    </div>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-subtle">
    {children}
  </p>
);

function ChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { name?: string; value?: number; dataKey?: string; payload?: { title: string } }[];
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-slate-200/90 bg-white/95 px-3.5 py-2.5 text-xs shadow-lg">
      <p className="mb-1.5 font-bold text-ink">{payload[0].payload?.title}</p>
      {payload.map((entry) => (
        <div key={entry.dataKey} className="flex items-center justify-between gap-4 tabular-nums">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span
              className={`size-2 rounded-full ${entry.dataKey === 'created' ? 'bg-primary' : 'bg-sky-500'}`}
            />
            {entry.name}
          </span>
          <strong className="text-ink">{entry.value ?? 0}</strong>
        </div>
      ))}
    </div>
  );
}

export function OperationsSection({ report }: Props) {
  const { orders } = report;
  const series = chartSeries(orders.daily);
  const weekly = orders.daily.length > 31;
  const delivered = orders.daily.reduce((n, d) => n + d.delivered, 0);
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card
        title="Solicitudes y entregas"
        description={`${weekly ? 'Por semana' : 'Por día'}: solicitudes creadas y entregas completadas en el período.`}
      >
        <div className="h-56 w-full pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={series} margin={{ top: 8, right: 8, left: -24, bottom: 0 }} barGap={4}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#64748B', fontSize: 11 }}
                interval="preserveStartEnd"
              />
              <YAxis
                allowDecimals={false}
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#64748B', fontSize: 11 }}
              />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(241, 245, 249, 0.7)' }} />
              <Bar dataKey="created" name="Solicitudes creadas" fill="#0F4C81" radius={[6, 6, 0, 0]} maxBarSize={22} />
              <Bar dataKey="delivered" name="Entregas completadas" fill="#38BDF8" radius={[6, 6, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-6 border-t border-slate-100 pt-3 text-xs">
          <span className="flex items-center gap-2 font-medium text-slate-700">
            <span className="size-3 rounded-xs bg-primary" /> Solicitudes creadas ({orders.total})
          </span>
          <span className="flex items-center gap-2 font-medium text-slate-700">
            <span className="size-3 rounded-xs bg-sky-400" /> Entregas completadas ({delivered})
          </span>
        </div>
      </Card>

      <Card
        title="Estado actual de las solicitudes del período"
        description="Dónde está hoy cada solicitud creada en el rango."
      >
        {orders.total ? (
          <div className="space-y-3.5">
            {STAGE_ORDER.map((stage) => (
              <BarRow
                key={stage}
                label={STAGE_LABELS[stage]}
                count={orders.byStage[stage] ?? 0}
                total={orders.total}
                color={
                  stage === 'DELIVERED'
                    ? 'bg-emerald-500'
                    : stage === 'CANCELLED'
                      ? 'bg-slate-400'
                      : stage === 'HELD'
                        ? 'bg-rose-500'
                        : 'bg-primary'
                }
              />
            ))}
          </div>
        ) : (
          <Empty>No hay solicitudes creadas en este período.</Empty>
        )}
      </Card>

      <Card title="Modalidad" description="Cómo eligieron recibir el servicio.">
        {orders.total ? (
          <div className="space-y-3.5">
            {Object.entries(orders.byMode).map(([mode, count]) => (
              <BarRow
                key={mode}
                label={MODE_SHORT_LABELS[mode] ?? mode}
                count={count}
                total={orders.total}
                color="bg-sky-500"
              />
            ))}
          </div>
        ) : (
          <Empty>No hay solicitudes creadas en este período.</Empty>
        )}
      </Card>

      {report.facilityId === null && (
        <Card title="Comparativo por sede" description="Solicitudes creadas en el período y lo cobrado.">
          {report.byFacility.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-500">
                  <tr className="border-b border-slate-100">
                    <th scope="col" className="py-2 pr-3 font-semibold">Sede</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Solicitudes</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Entregadas</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Canceladas</th>
                    <th scope="col" className="py-2 text-right font-semibold">Cobrado</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums text-ink">
                  {report.byFacility.map((f) => (
                    <tr key={f.facilityId} className="border-b border-slate-50 last:border-0">
                      <th scope="row" className="py-2 pr-3 font-semibold">{f.name}</th>
                      <td className="py-2 pr-3 text-right">{f.orders}</td>
                      <td className="py-2 pr-3 text-right">{f.delivered}</td>
                      <td className="py-2 pr-3 text-right">{f.cancelled}</td>
                      <td className="py-2 text-right">{money(f.collected)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>Ninguna sede recibió solicitudes en este período.</Empty>
          )}
        </Card>
      )}
    </div>
  );
}

function PunctualityCard({ title, data, overdue }: { title: string; data: ReportPunctuality; overdue: number }) {
  const rate = onTimeRate(data);
  const measured = data.onTime + data.late;
  return (
    <Card
      title={title}
      description="Tramos completados en el período, comparados con el fin de la franja reservada."
      aside={
        rate !== null && (
          <span className="rounded-full border border-primary/15 bg-primary-soft px-3 py-1 font-mono text-xs font-bold tabular-nums text-primary">
            {rate}% a tiempo
          </span>
        )
      }
    >
      {data.completed ? (
        <div className="space-y-3.5">
          <BarRow label="A tiempo" count={data.onTime} total={measured} color="bg-emerald-500" />
          <BarRow label="Fuera de la franja" count={data.late} total={measured} color="bg-rose-500" />
          {data.withoutSlot > 0 && (
            <p className="text-[11px] text-subtle">
              {data.withoutSlot} {data.withoutSlot === 1 ? 'tramo no tenía' : 'tramos no tenían'} franja
              reservada y no se cuentan en el porcentaje.
            </p>
          )}
        </div>
      ) : (
        <Empty>No se completaron tramos en este período.</Empty>
      )}
      <p className="border-t border-slate-100 pt-3 text-xs text-slate-700">
        Vencidos ahora: <strong className="tabular-nums text-ink">{overdue}</strong>{' '}
        <span className="text-subtle">(abiertos con la franja ya terminada)</span>
      </p>
    </Card>
  );
}

export function PunctualitySection({ report }: Props) {
  const p = report.punctuality;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <PunctualityCard title="Recogidas" data={p.pickup} overdue={p.overdueNow.pickup} />
      <PunctualityCard title="Entregas" data={p.delivery} overdue={p.overdueNow.delivery} />
      <Card title="Tiempo de ciclo" description="Desde que el cliente crea la solicitud hasta que la recibe.">
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Promedio solicitud a entrega" value={hours(p.averageCycleHours)} />
          <Stat label="Promedio en planta" value={hours(report.plant.averagePlantHours)} hint="De la recepción a lista" />
        </div>
      </Card>
    </div>
  );
}

export function RevenueSection({ report }: Props) {
  const r = report.revenue;
  const c = report.current;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card
        title="Cobrado en el período"
        description="Solicitudes creadas en el rango, pagadas y no canceladas. Los montos incluyen impuestos."
      >
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Cobrado" value={money(r.collected)} hint={`${r.paidOrders} solicitudes pagadas`} />
          <Stat label="Neto tras reembolsos" value={money(r.net)} hint={`Reembolsos: ${money(r.refunds)}`} />
          <Stat label="Ticket promedio" value={money(r.averageTicket)} />
          <Stat label="Impuestos" value={money(r.tax)} />
          <Stat label="Descuentos otorgados" value={money(r.discounts)} hint="Promociones y membresías" />
          <Stat label="Recargos logísticos" value={money(r.logisticsFees)} />
        </div>
      </Card>
      <Card title="Por cobrar" description="Lo que aún falta cobrar o definir.">
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Pendientes de pago" value={money(r.unpaid.amount)} hint={`${r.unpaid.orders} solicitudes del período`} />
          <Stat label="Importe por definir" value={r.pendingAmount} hint="Solicitudes del período esperando pesaje" />
          <Stat label="Cargos pendientes" value={money(c.chargesPending.amount)} hint={`${c.chargesPending.count} cargos, a hoy`} />
          <Stat label="Ajustes por aprobar" value={c.adjustmentsPending} hint="Esperando al cliente, a hoy" />
        </div>
      </Card>
    </div>
  );
}

export function PlantSection({ report }: Props) {
  const { plant, current, incidents } = report;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card title="Planta" description="Pesaje de las solicitudes del período y carga actual.">
        <div className="grid grid-cols-2 gap-3">
          <Stat label="En planta ahora" value={current.inPlant} />
          <Stat label="Esperando pesaje ahora" value={current.pendingWeighing} />
          <Stat label="Solicitudes pesadas" value={plant.weighedOrders} />
          <Stat label="Peso registrado" value={`${plant.weighedLb.toLocaleString('en-US')} lb`} />
          <Stat label="Tiempo promedio en planta" value={hours(plant.averagePlantHours)} hint="De la recepción a lista" />
        </div>
      </Card>
      <Card
        title="Incidencias"
        description="Registradas en el período."
        aside={
          <span className="rounded-full border border-slate-200 bg-white px-3 py-1 font-mono text-xs font-bold tabular-nums text-ink">
            {pct(incidents.ordersWithIncidents, report.orders.total)}% de solicitudes
          </span>
        }
      >
        <div className="grid grid-cols-3 gap-3">
          <Stat label="Total" value={incidents.total} />
          <Stat label="Abiertas" value={incidents.open} />
          <Stat label="Resueltas" value={incidents.resolved} />
        </div>
        {incidents.total ? (
          <div className="space-y-3.5">
            {Object.entries(incidents.bySeverity).map(([severity, count]) => (
              <BarRow
                key={severity}
                label={`Severidad ${SEVERITY_LABELS[severity]?.toLowerCase() ?? severity}`}
                count={count}
                total={incidents.total}
                color={severity === 'CRITICAL' || severity === 'HIGH' ? 'bg-rose-500' : 'bg-amber-400'}
              />
            ))}
          </div>
        ) : (
          <Empty>No se registraron incidencias en este período.</Empty>
        )}
        <p className="border-t border-slate-100 pt-3 text-xs text-slate-700">
          Tiempo promedio de resolución:{' '}
          <strong className="text-ink">{hours(incidents.averageResolutionHours)}</strong>
        </p>
      </Card>
    </div>
  );
}

export function CustomersSection({ report }: Props) {
  const c = report.customers;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card title="Clientes con solicitudes" description="Clientes que crearon al menos una solicitud en el período.">
        <div className="grid grid-cols-3 gap-3">
          <Stat label="Activos" value={c.active} />
          <Stat label="Primera solicitud" value={c.firstTime} hint="Nunca habían pedido" />
          <Stat label="Recurrentes" value={c.returning} hint="Ya habían pedido antes" />
        </div>
        {c.active > 0 && (
          <div className="space-y-3.5">
            <BarRow label="Primera solicitud" count={c.firstTime} total={c.active} color="bg-sky-500" />
            <BarRow label="Recurrentes" count={c.returning} total={c.active} color="bg-primary" />
          </div>
        )}
      </Card>
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  FileSpreadsheet,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PageHeader } from '../../components/common/PageHeader';
import { MetricCard } from '../../components/common/MetricCard';
import { AnimatedPillTabs } from '../../components/ui/AnimatedPillTabs';
import { btnPrimary, btnSecondary, btnSecondarySm, field } from '../../shared/ui/controls';
import { getFacilities } from '../../services/api/geoApi';
import {
  getReportOrders,
  getReportSummary,
  type ReportSummary,
} from '../../services/api/reportsApi';
import {
  PERIOD_LABELS,
  formatDate,
  money,
  onTimeRate,
  ordersCsv,
  pct,
  periodRange,
  rangeError,
  todayIn,
  type ReportPeriod,
} from './reportModel';
import {
  CustomersSection,
  OperationsSection,
  PlantSection,
  PunctualitySection,
  RevenueSection,
} from './ReportSections';

type ReportTab = 'OPERACION' | 'PUNTUALIDAD' | 'INGRESOS' | 'PLANTA' | 'CLIENTES';

const TABS: { id: ReportTab; label: string }[] = [
  { id: 'OPERACION', label: 'Operación' },
  { id: 'PUNTUALIDAD', label: 'Puntualidad' },
  { id: 'INGRESOS', label: 'Ingresos' },
  { id: 'PLANTA', label: 'Planta e incidencias' },
  { id: 'CLIENTES', label: 'Clientes' },
];

const errorText = (error: unknown) =>
  error instanceof Error && error.message ? error.message : 'No se pudo cargar el reporte.';

export const ReportsPage: React.FC = () => {
  const { currentUser, showToast } = useApp();
  const isAdmin = currentUser.role === 'ADMIN';

  const [tab, setTab] = useState<ReportTab>('OPERACION');
  const [period, setPeriod] = useState<ReportPeriod>('LAST_30');
  const today = todayIn();
  const [custom, setCustom] = useState(() => periodRange('LAST_30', today));
  const [facilityId, setFacilityId] = useState('');
  const [facilities, setFacilities] = useState<{ id: string; name: string }[]>([]);

  const [report, setReport] = useState<ReportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [exporting, setExporting] = useState(false);

  const range = period === 'CUSTOM' ? custom : periodRange(period, today);
  const invalidRange = period === 'CUSTOM' ? rangeError(custom.from, custom.to) : null;
  const query = useMemo(
    () => ({ from: range.from, to: range.to, facilityId: isAdmin && facilityId ? facilityId : undefined }),
    [range.from, range.to, facilityId, isAdmin],
  );

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    getFacilities()
      .then((list) => {
        if (active) setFacilities(list.map((f) => ({ id: f.id, name: f.name ?? 'Sede' })));
      })
      // Sin la lista se puede seguir viendo el consolidado de todas las sedes.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isAdmin]);

  useEffect(() => {
    if (invalidRange) return;
    let active = true;
    setLoading(true);
    setError(null);
    getReportSummary(query)
      .then((data) => {
        if (active) setReport(data);
      })
      .catch((e) => {
        if (active) setError(errorText(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, invalidRange, reloadKey]);

  const handleExport = useCallback(async () => {
    setExporting(true);
    try {
      const data = await getReportOrders(query);
      const blob = new Blob([ordersCsv(data.rows, data.range.timezone)], {
        type: 'text/csv;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `solicitudes_${data.range.from}_${data.range.to}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast({
        type: data.truncated ? 'warning' : 'success',
        title: 'Reporte exportado',
        message: data.truncated
          ? `Se descargaron las primeras ${data.rows.length} solicitudes. Acorta el rango para obtener el resto.`
          : `Se descargaron ${data.rows.length} solicitudes del período.`,
      });
    } catch (e) {
      showToast({ type: 'error', title: 'No se pudo exportar', message: errorText(e) });
    } finally {
      setExporting(false);
    }
  }, [query, showToast]);

  const facilityName = facilities.find((f) => f.id === facilityId)?.name;
  const scopeLabel = !isAdmin ? 'Tu sede' : facilityName ?? 'Todas las sedes';
  const shown = report && !error ? report : null;
  const deliveryRate = shown ? onTimeRate(shown.punctuality.delivery) : null;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Reportes"
        subtitle="Operación, puntualidad, ingresos e incidencias con los datos del servidor."
        actions={
          <div className="flex items-center gap-3 print:hidden">
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting || !!invalidRange}
              className={btnSecondary}
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" aria-hidden />
              <span>{exporting ? 'Exportando...' : 'Exportar solicitudes (CSV)'}</span>
            </button>
            <button type="button" onClick={() => window.print()} disabled={!shown} className={btnPrimary}>
              <Printer className="h-4 w-4" aria-hidden />
              <span>Imprimir / PDF</span>
            </button>
          </div>
        }
      />

      <div className="fintech-card flex flex-col gap-4 p-5 text-xs lg:flex-row lg:items-end lg:justify-between print:hidden">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1.5 font-semibold text-slate-600">
            <span className="flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-primary" aria-hidden /> Período
            </span>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as ReportPeriod)}
              className={`${field} w-48`}
            >
              {(Object.keys(PERIOD_LABELS) as ReportPeriod[]).map((p) => (
                <option key={p} value={p}>
                  {PERIOD_LABELS[p]}
                </option>
              ))}
            </select>
          </label>
          {period === 'CUSTOM' && (
            <>
              <label className="flex flex-col gap-1.5 font-semibold text-slate-600">
                Desde
                <input
                  type="date"
                  value={custom.from}
                  max={today}
                  onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))}
                  className={`${field} w-40`}
                  aria-invalid={!!invalidRange}
                  aria-describedby={invalidRange ? 'report-range-error' : undefined}
                />
              </label>
              <label className="flex flex-col gap-1.5 font-semibold text-slate-600">
                Hasta
                <input
                  type="date"
                  value={custom.to}
                  max={today}
                  onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))}
                  className={`${field} w-40`}
                  aria-invalid={!!invalidRange}
                  aria-describedby={invalidRange ? 'report-range-error' : undefined}
                />
              </label>
            </>
          )}
          {isAdmin ? (
            <label className="flex flex-col gap-1.5 font-semibold text-slate-600">
              <span className="flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-primary" aria-hidden /> Sede
              </span>
              <select value={facilityId} onChange={(e) => setFacilityId(e.target.value)} className={`${field} w-56`}>
                <option value="">Todas las sedes</option>
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="flex items-center gap-1.5 pb-2.5 font-semibold text-slate-600">
              <Building2 className="h-4 w-4 text-primary" aria-hidden /> Solo tu sede
            </p>
          )}
        </div>
        <p className="text-slate-500 lg:text-right">
          {formatDate(range.from)} al {formatDate(range.to)} · {scopeLabel}
        </p>
      </div>

      {invalidRange && (
        <p id="report-range-error" role="alert" className="text-sm font-semibold text-rose-700">
          {invalidRange}
        </p>
      )}

      {error && !invalidRange && (
        <div role="alert" className="fintech-card flex flex-wrap items-center justify-between gap-3 border-rose-200 p-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-rose-700">
            <AlertTriangle className="h-4 w-4" aria-hidden /> {error}
          </p>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} className={btnSecondarySm}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Reintentar
          </button>
        </div>
      )}

      {!shown && loading && !error && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 2xl:grid-cols-5" aria-busy="true" aria-label="Cargando reporte">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      )}

      {shown && (
        <div className={`space-y-8 transition-opacity ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 2xl:grid-cols-5">
            <MetricCard
              title="Solicitudes"
              value={shown.orders.total}
              subtitle={`${shown.orders.inProgress} en curso · ${shown.orders.cancelled} canceladas`}
              icon={<BarChart3 className="h-5 w-5 text-sky-700" />}
            />
            <MetricCard
              title="Entregadas"
              value={shown.orders.delivered}
              subtitle={`${pct(shown.orders.delivered, shown.orders.total)}% de las solicitudes`}
              variant="success"
              icon={<CheckCircle2 className="h-5 w-5 text-emerald-600" />}
            />
            <MetricCard
              title="Entregas a tiempo"
              value={deliveryRate === null ? 'Sin datos' : `${deliveryRate}%`}
              subtitle="Dentro de la franja reservada"
              icon={<Clock className="h-5 w-5 text-emerald-600" />}
            />
            <MetricCard
              title="Cobrado"
              value={money(shown.revenue.collected)}
              subtitle={`Ticket promedio ${money(shown.revenue.averageTicket)}`}
              variant="aqua"
              icon={<DollarSign className="h-5 w-5 text-sky-600" />}
            />
            <MetricCard
              title="Incidencias abiertas"
              value={shown.incidents.open}
              subtitle={`${shown.incidents.total} registradas en el período`}
              variant={shown.incidents.open > 0 ? 'urgent' : 'default'}
              icon={<AlertTriangle className="h-5 w-5 text-rose-600" />}
            />
          </div>

          <div className="overflow-x-auto pb-1 print:hidden">
            <AnimatedPillTabs<ReportTab>
              layoutId="reports-active-tab"
              ariaLabel="Secciones del reporte"
              value={tab}
              onChange={setTab}
              items={TABS}
            />
          </div>

          <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label}>
            {tab === 'OPERACION' && <OperationsSection report={shown} />}
            {tab === 'PUNTUALIDAD' && <PunctualitySection report={shown} />}
            {tab === 'INGRESOS' && <RevenueSection report={shown} />}
            {tab === 'PLANTA' && <PlantSection report={shown} />}
            {tab === 'CLIENTES' && <CustomersSection report={shown} />}
          </div>

          <p className="text-[11px] text-subtle">
            Calculado por el servidor el{' '}
            {new Date(shown.generatedAt).toLocaleString('es-EC', { timeZone: shown.range.timezone })} · Fechas en
            la zona horaria {shown.range.timezone}.
          </p>
        </div>
      )}
    </div>
  );
};

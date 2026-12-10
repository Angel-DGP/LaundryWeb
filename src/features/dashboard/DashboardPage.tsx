import React, { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../../components/common/PageHeader';
import { useApp } from '../../context/AppContext';
import { getFacilities } from '../../services/api/geoApi';
import { BranchCapacityList } from './BranchCapacityList';
import { DashboardHeader } from './DashboardHeader';
import { attentionItems, attentionTotal } from './dashboardModel';
import { FleetAvailabilityChart } from './FleetAvailabilityChart';
import { OperationalAlerts, type AlertsStatus } from './OperationalAlerts';
import { OperationalFlowChart } from './OperationalFlowChart';
import { OperationalSummary } from './OperationalSummary';
import { RecentActivityList } from './RecentActivityList';
import { RequestsActivityChart } from './RequestsActivityChart';
import { useDashboardData } from './useDashboardData';

// Pantalla de monitoreo: todo sale del servidor (/reports, /kyc, /incidents). No tiene
// acciones propias; cada bloque enlaza al módulo que gestiona lo que muestra.
export const DashboardPage: React.FC = () => {
  const { currentUser } = useApp();
  const isAdmin = currentUser.role === 'ADMIN';

  const [facilityId, setFacilityId] = useState('');
  const [facilities, setFacilities] = useState<{ id: string; name: string }[]>([]);
  const data = useDashboardData(isAdmin ? facilityId : '', isAdmin);
  const { summary, live, kyc, incidents } = data;

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    getFacilities()
      .then((list) => {
        if (active) setFacilities(list.map((f) => ({ id: f.id, name: f.name ?? 'Sede' })));
      })
      // Sin la lista se sigue viendo el consolidado de todas las sedes.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const items = useMemo(
    () =>
      attentionItems({
        live: live.data,
        summary: summary.data,
        activeIncidents: incidents.count,
        pendingKyc: kyc ? (kyc.data ?? null) : null,
        facilityFiltered: isAdmin && facilityId !== '',
      }),
    [live.data, summary.data, incidents.count, kyc, isAdmin, facilityId],
  );

  // Una fuente cuenta como no disponible si falló su última consulta, aunque conserve datos
  // anteriores: con datos viejos no se afirma que todo esté al día.
  const unavailable = [
    live.error || (!live.loading && !live.data) ? 'solicitudes sin chofer' : '',
    summary.error || (!summary.loading && !summary.data) ? 'franjas vencidas' : '',
    incidents.error ? 'incidencias' : '',
    kyc && (kyc.error || (!kyc.loading && kyc.data === null)) ? 'verificaciones de identidad' : '',
  ].filter(Boolean);
  const attentionLoading =
    (live.loading && !live.data) ||
    (summary.loading && !summary.data) ||
    incidents.loading ||
    !!(kyc && kyc.loading && kyc.data === null);
  const total = attentionTotal(items);
  const alertsStatus: AlertsStatus = attentionLoading
    ? 'loading'
    : unavailable.length === 0
      ? 'ready'
      : unavailable.length >= (kyc ? 4 : 3)
        ? 'error'
        : 'partial';

  const sources = [summary, live];
  const updatedAt = sources.every((s) => s.updatedAt !== null)
    ? Math.min(...sources.map((s) => s.updatedAt as number))
    : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dashboard operativo"
        subtitle="Monitoreo y seguimiento de operaciones"
      />

      <DashboardHeader
        isAdmin={isAdmin}
        facilities={facilities}
        facilityId={facilityId}
        onFacilityChange={setFacilityId}
        updatedAt={updatedAt}
        stale={sources.some((s) => s.error !== null)}
        loading={sources.some((s) => s.loading)}
        timezone={live.data?.timezone}
        onRefresh={() => void data.reload()}
      />

      <OperationalSummary
        summary={summary}
        attention={{
          total: attentionLoading ? null : alertsStatus === 'ready' || total > 0 ? total : null,
          loading: attentionLoading,
          partial: alertsStatus === 'partial' || alertsStatus === 'error',
        }}
      />

      <OperationalAlerts
        items={items}
        status={alertsStatus}
        unavailable={unavailable}
        onRetry={() => void data.reload()}
      />

      <div className="grid grid-cols-12 gap-5">
        <RequestsActivityChart summary={summary} onRetry={() => void data.reload()} />
        <OperationalFlowChart live={live} onRetry={() => void data.reload()} />
        <BranchCapacityList live={live} onRetry={() => void data.reload()} />
        <FleetAvailabilityChart live={live} onRetry={() => void data.reload()} />
        <RecentActivityList live={live} onRetry={() => void data.reload()} />
      </div>
    </div>
  );
};

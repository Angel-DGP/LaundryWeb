import type { Order } from '../../../types';
import {
  isIncidentActive,
  type ServerIncident,
} from '../../../services/api/incidentsApi';
import { AGENDA_TIMEZONE } from '../../../services/api/slotsApi';
import { btnSecondarySm } from '../../../shared/ui/controls';
import { ActivityTimeline } from './ActivityTimeline';
import { IncidentSummaryCard } from './IncidentSummaryCard';
export { formatActor } from '../model/orderDisplay';
export { STATUS_LABELS_HUMAN } from '../model/activityLabels';

export function ActivityTab({
  order,
  orderIncidents,
  onOpenIncidentModal,
  timezone = AGENDA_TIMEZONE,
}: {
  order: Order;
  orderIncidents: ServerIncident[];
  onOpenIncidentModal(): void;
  timezone?: string;
}) {
  const open = orderIncidents.filter((i) => i.status === 'OPEN').length;
  const inReview = orderIncidents.filter(
    (i) => i.status === 'IN_REVIEW',
  ).length;
  const resolved = orderIncidents.filter((i) => !isIncidentActive(i)).length;
  return (
    <div className="detail-activity-grid">
      <ActivityTimeline order={order} timezone={timezone} />
      <section
        aria-label="Incidencias y evidencias"
        className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">
            Incidencias y evidencias
          </h2>
          <button
            type="button"
            className={btnSecondarySm}
            onClick={onOpenIncidentModal}
          >
            Registrar
          </button>
        </div>
        <p className="mt-2 text-xs text-subtle">
          {open} abiertas ? {inReview} en revisi?n ? {resolved} resueltas ?{' '}
          {orderIncidents.length} en total
        </p>
        <div className="mt-4 space-y-3">
          {orderIncidents.length ? (
            orderIncidents.map((inc) => (
              <IncidentSummaryCard key={inc.id} incident={inc} />
            ))
          ) : (
            <p className="text-sm text-subtle">
              Sin incidencias registradas en esta solicitud.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

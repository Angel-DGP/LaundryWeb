import type { Order, OrderTimelineEvent } from '../../../types';
import { operationalStage } from '../../../services/fulfillment';
import { STATUS_LABELS_HUMAN } from './activityLabels';

export function presentEventLabel(event: OrderTimelineEvent) {
  const translation = STATUS_LABELS_HUMAN[event.status] ?? 'Evento registrado';
  return event.label?.startsWith('Estado:')
    ? event.label.replace(/^Estado:\s*\w+/, translation)
    : event.label || translation;
}

export function eventTime(event: OrderTimelineEvent, timezone?: string) {
  return event.createdAt &&
    timezone &&
    Number.isFinite(Date.parse(event.createdAt))
    ? new Intl.DateTimeFormat('es-EC', {
        timeZone: timezone,
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(event.createdAt))
    : event.timestamp;
}

export function serviceQuantity(order: Order) {
  if (order.pricing?.pricingModel === 'PER_WEIGHT') {
    return order.pricing.measuredWeight !== undefined
      ? `${order.pricing.measuredWeight.toLocaleString('es-EC')} ${order.pricing.weightUnit ?? 'LB'}`
      : 'Servicio por peso';
  }
  return `${order.itemCount} prendas`;
}

export function progressPhase(stage: string): number | null {
  if (['CREATED', 'DRAFT', 'PAYMENT_PENDING'].includes(stage)) return 0;
  if (
    [
      'CONFIRMED',
      'PICKUP_PENDING',
      'PICKUP_ASSIGNED',
      'HEADING_TO_PICKUP',
      'ARRIVED_FOR_PICKUP',
      'PICKED_UP',
      'HEADING_TO_FACILITY',
      'ARRIVED_AT_FACILITY',
    ].includes(stage)
  )
    return 1;
  if (
    [
      'AWAITING_INTAKE',
      'AT_FACILITY',
      'WEIGHING',
      'INSPECTION',
      'PRICING_PENDING',
      'CUSTOMER_APPROVAL_PENDING',
      'IN_PROCESS',
      'QUALITY_CONTROL',
    ].includes(stage)
  )
    return 2;
  if (
    [
      'READY',
      'READY_FOR_PICKUP',
      'READY_FOR_DELIVERY',
      'DELIVERY_SCHEDULED',
      'DELIVERY_ASSIGNED',
      'OUT_FOR_DELIVERY',
      'ARRIVED_FOR_DELIVERY',
    ].includes(stage)
  )
    return 3;
  if (['DELIVERED', 'CLOSED', 'COMPLETED'].includes(stage)) return 4;
  return null;
}

export function requestProgress(order: Order) {
  const stage = operationalStage(order);
  const cancelled = stage === 'CANCELLED';
  const held =
    ['QUARANTINE', 'INCIDENT'].includes(stage) ||
    (!!order.intakeHold && !order.intakeHold.resolvedAt);
  const previous = [...order.timeline]
    .reverse()
    .find((e) => progressPhase(e.status) !== null);
  const index = cancelled
    ? null
    : (progressPhase(stage) ??
      (order.previousStatus
        ? progressPhase(order.previousStatus)
        : previous
          ? progressPhase(previous.status)
          : null));
  return {
    index,
    cancelled,
    held,
    closed: ['CLOSED', 'COMPLETED'].includes(stage),
  };
}

export const ACTIVITY_PHASES = [
  'Confirmación',
  'Recogida',
  'En planta',
  'Despacho y entrega',
  'Finalización',
];
export function activityPhase(status: string) {
  if (status === 'CONFIRMED') return ACTIVITY_PHASES[0];
  return (
    ACTIVITY_PHASES[progressPhase(status) ?? -1] ??
    (['QUARANTINE', 'INCIDENT'].includes(status)
      ? 'Incidencias'
      : status === 'CANCELLED'
        ? 'Cancelación'
        : 'Otros eventos')
  );
}

// Agrupa solo registros contiguos: un retorno a una etapa nunca reordena el historial.
export function groupActivity(events: OrderTimelineEvent[], timezone: string) {
  const dateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
  });
  const groups: {
    key: string;
    date: string;
    phase: string;
    events: OrderTimelineEvent[];
  }[] = [];
  for (const event of events) {
    const date =
      event.createdAt && Number.isFinite(Date.parse(event.createdAt))
        ? dateFormatter.format(new Date(event.createdAt))
        : '';
    const phase = activityPhase(event.status);
    const last = groups.at(-1);
    if (last && last.date === date && last.phase === phase)
      last.events.push(event);
    else
      groups.push({
        key: `${date}:${phase}:${event.id}`,
        date,
        phase,
        events: [event],
      });
  }
  return groups;
}

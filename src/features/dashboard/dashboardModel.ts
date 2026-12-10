import type {
  DriverState,
  ReportLive,
  ReportSummary,
} from '../../services/api/reportsApi';

// Presentación del dashboard operativo. El servidor calcula los datos; aquí solo se agrupan,
// se rotulan y se ordenan para mostrarlos. No hay reglas de negocio.

// ---- Actividad de solicitudes

export type ActivityPeriod = '7' | '30';

export const ACTIVITY_PERIOD_LABELS: Record<ActivityPeriod, string> = {
  '7': 'Últimos 7 días',
  '30': 'Últimos 30 días',
};

export type DailyPoint = ReportSummary['orders']['daily'][number];

const dayLabel = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('es-EC', { timeZone: 'UTC', ...options });

/** Serie del gráfico: los últimos N días de la serie diaria que entrega el servidor. */
export function activitySeries(daily: DailyPoint[], period: ActivityPeriod) {
  return daily.slice(-Number(period)).map((d) => ({
    label: dayLabel(d.date, period === '7' ? { weekday: 'short', day: 'numeric' } : { day: 'numeric', month: 'short' }),
    title: dayLabel(d.date, { weekday: 'long', day: 'numeric', month: 'long' }),
    created: d.created,
    delivered: d.delivered,
  }));
}

export const hasActivity = (series: { created: number; delivered: number }[]) =>
  series.some((d) => d.created > 0 || d.delivered > 0);

// ---- Resumen operativo

/** Solicitudes registradas hoy: el último día de la serie, que termina en la fecha actual. */
export function requestsToday(summary: ReportSummary): number {
  const last = summary.orders.daily.at(-1);
  return last && last.date === summary.range.to ? last.created : 0;
}

export interface SlaResult {
  /** Porcentaje a tiempo, o null si no hubo servicios con franja que evaluar. */
  rate: number | null;
  measured: number;
  late: number;
}

/** Cumplimiento de la franja comprometida, sumando recogidas y entregas con franja. */
export function slaCompliance(p: ReportSummary['punctuality']): SlaResult {
  const onTime = p.pickup.onTime + p.delivery.onTime;
  const late = p.pickup.late + p.delivery.late;
  const measured = onTime + late;
  return { rate: measured ? Math.round((onTime / measured) * 100) : null, measured, late };
}

// ---- Ciclo operativo

export type Phase = 'PICKUP' | 'PLANT' | 'DELIVERY';

export const PHASES: { id: Phase; label: string; path: string }[] = [
  { id: 'PICKUP', label: 'Recogida y despacho', path: '/operations/dispatch' },
  { id: 'PLANT', label: 'Planta de lavado', path: '/operations/plant' },
  { id: 'DELIVERY', label: 'Entrega a domicilio', path: '/operations/deliveries' },
];

// Cada estado del servidor se agrupa con la misma etapa que usa el backend; aquí solo se le
// pone un rótulo corto para el desglose.
const STATUS_PARTS: Record<Phase, { label: string; statuses: string[] }[]> = {
  PICKUP: [
    { label: 'sin chofer', statuses: ['CONFIRMED'] },
    { label: 'con chofer asignado', statuses: ['PICKUP_ASSIGNED'] },
    { label: 'en recogida', statuses: ['HEADING_TO_PICKUP', 'ARRIVED_FOR_PICKUP'] },
    { label: 'recogidas', statuses: ['PICKED_UP'] },
    { label: 'hacia planta', statuses: ['HEADING_TO_FACILITY'] },
  ],
  PLANT: [
    { label: 'recibidas', statuses: ['AT_FACILITY'] },
    { label: 'en pesaje', statuses: ['WEIGHING'] },
    { label: 'en inspección', statuses: ['INSPECTION'] },
    { label: 'con precio por definir', statuses: ['PRICING_PENDING', 'CUSTOMER_APPROVAL_PENDING'] },
    { label: 'en lavado', statuses: ['IN_PROCESS'] },
    { label: 'en control de calidad', statuses: ['QUALITY_CONTROL'] },
  ],
  DELIVERY: [
    { label: 'listas para entrega', statuses: ['READY_FOR_DELIVERY'] },
    { label: 'listas para retiro', statuses: ['READY_FOR_PICKUP'] },
    { label: 'con chofer asignado', statuses: ['DELIVERY_ASSIGNED'] },
    { label: 'en reparto', statuses: ['OUT_FOR_DELIVERY', 'ARRIVED_FOR_DELIVERY'] },
  ],
};

export interface PhaseRow {
  id: Phase;
  label: string;
  path: string;
  count: number;
  /** Desglose por estado, solo con los que tienen solicitudes. */
  parts: { label: string; count: number }[];
}

export interface FlowModel {
  phases: PhaseRow[];
  /** Solicitudes activas: la suma de las tres fases, sin contar ninguna dos veces. */
  total: number;
  /** Fuera de las tres fases: no avanzan por el ciclo hasta resolverse. */
  paymentPending: number;
  held: number;
  /** Mayor cantidad entre las fases: escala común de las barras. */
  max: number;
}

export function flowModel(open: ReportLive['open']): FlowModel {
  const phases = PHASES.map((phase) => {
    const parts = STATUS_PARTS[phase.id]
      .map((p) => ({
        label: p.label,
        count: p.statuses.reduce((n, s) => n + (open.byStatus[s] ?? 0), 0),
      }))
      .filter((p) => p.count > 0);
    return { ...phase, count: open.byStage[phase.id] ?? 0, parts };
  });
  return {
    phases,
    total: phases.reduce((n, p) => n + p.count, 0),
    paymentPending: open.byStage.PAYMENT ?? 0,
    held: open.byStage.HELD ?? 0,
    max: Math.max(0, ...phases.map((p) => p.count)),
  };
}

// ---- Flota

export const FLEET_STATES: { id: DriverState; label: string; color: string }[] = [
  { id: 'AVAILABLE', label: 'Disponibles', color: '#55A88B' },
  { id: 'ON_SERVICE', label: 'En servicio', color: '#2F6FA3' },
  { id: 'BREAK', label: 'En pausa', color: '#D6AE52' },
  { id: 'OFFLINE', label: 'Desconectados', color: '#9AA5B1' },
];

export function fleetModel(fleet: ReportLive['fleet']) {
  return {
    total: fleet.total,
    connected: fleet.total - (fleet.byStatus.OFFLINE ?? 0),
    segments: FLEET_STATES.map((s) => ({ ...s, count: fleet.byStatus[s.id] ?? 0 })),
  };
}

// ---- Capacidad de sedes

export type UtilizationTone = 'normal' | 'high' | 'over';

export interface CapacityRow {
  facilityId: string;
  name: string;
  active: boolean;
  capacityKg: number | null;
  receivedKg: number;
  unweighedOrders: number;
  /** Porcentaje de uso; null si la sede no tiene capacidad configurada. */
  percent: number | null;
  /** Capacidad restante en kg (negativa si se superó). */
  remainingKg: number | null;
  tone: UtilizationTone;
}

// Mismo umbral que ya usaba el dashboard (80 %); se agrega rojo solo para una carga que
// supera la capacidad configurada. Es únicamente un énfasis visual: no bloquea nada.
export const toneFor = (percent: number | null): UtilizationTone =>
  percent === null ? 'normal' : percent >= 100 ? 'over' : percent >= 80 ? 'high' : 'normal';

const round1 = (n: number) => Math.round(n * 10) / 10;

export function capacityRows(facilities: ReportLive['facilities']): CapacityRow[] {
  return facilities
    .map((f) => {
      const hasCapacity = !!f.capacityKg && f.capacityKg > 0;
      const percent = hasCapacity ? Math.round((f.receivedKg / f.capacityKg!) * 100) : null;
      return {
        facilityId: f.facilityId,
        name: f.name,
        active: f.active,
        capacityKg: hasCapacity ? f.capacityKg : null,
        receivedKg: f.receivedKg,
        unweighedOrders: f.unweighedOrders,
        percent,
        remainingKg: hasCapacity ? round1(f.capacityKg! - f.receivedKg) : null,
        tone: toneFor(percent),
      };
    })
    // Las más cargadas primero; las que no tienen capacidad configurada, al final.
    .sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1) || a.name.localeCompare(b.name, 'es'));
}

export const kg = (value: number) =>
  `${value.toLocaleString('en-US', { maximumFractionDigits: 1 })} kg`;

// ---- Atención requerida

export interface AttentionItem {
  id: 'unassigned' | 'overdue' | 'incidents' | 'kyc';
  title: string;
  detail: string;
  count: number;
  path: string;
  action: string;
  tone: 'amber' | 'rose' | 'sky';
}

const orderRef = (n: number) => `SOL-${String(n).padStart(4, '0')}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export interface AttentionInput {
  live: ReportLive | null;
  summary: ReportSummary | null;
  activeIncidents: number | null;
  /** null si el usuario no revisa KYC (no es administrador). */
  pendingKyc: number | null;
  /** Las incidencias y KYC no se filtran por sede. */
  facilityFiltered: boolean;
}

export function attentionItems(input: AttentionInput): AttentionItem[] {
  const items: AttentionItem[] = [];
  const { live, summary } = input;
  if (live) {
    const { pickup, delivery } = live.open.queues;
    const count = pickup.count + delivery.count;
    if (count) {
      const parts = [
        pickup.count ? plural(pickup.count, 'recogida', 'recogidas') : '',
        delivery.count ? plural(delivery.count, 'entrega', 'entregas') : '',
      ].filter(Boolean);
      const first = pickup.first[0] ?? delivery.first[0];
      items.push({
        id: 'unassigned',
        title: 'Solicitudes sin chofer asignado',
        detail: `${parts.join(' · ')}${first ? ` · Más antigua: ${orderRef(first.number)}` : ''}`,
        count,
        path: '/operations/dispatch',
        action: 'Asignar',
        tone: 'amber',
      });
    }
  }
  if (summary) {
    const { pickup, delivery } = summary.punctuality.overdueNow;
    const count = pickup + delivery;
    if (count)
      items.push({
        id: 'overdue',
        title: 'Servicios con la franja vencida',
        detail: [
          pickup ? plural(pickup, 'recogida', 'recogidas') : '',
          delivery ? plural(delivery, 'entrega', 'entregas') : '',
        ]
          .filter(Boolean)
          .join(' · '),
        count,
        path: '/operations/orders',
        action: 'Revisar',
        tone: 'rose',
      });
  }
  if (input.activeIncidents) {
    items.push({
      id: 'incidents',
      title: 'Incidencias por resolver',
      detail: input.facilityFiltered ? 'Incluye todas las sedes' : 'Abiertas o en revisión',
      count: input.activeIncidents,
      path: '/operations/incidents',
      action: 'Gestionar',
      tone: 'amber',
    });
  }
  if (input.pendingKyc) {
    items.push({
      id: 'kyc',
      title: 'Verificaciones de identidad pendientes',
      detail: input.facilityFiltered ? 'Incluye todas las sedes' : 'Clientes esperando revisión',
      count: input.pendingKyc,
      path: '/customers/kyc',
      action: 'Evaluar',
      tone: 'sky',
    });
  }
  return items;
}

export const attentionTotal = (items: AttentionItem[]) => items.reduce((n, i) => n + i.count, 0);

// ---- Actividad reciente

export function eventTime(iso: string, timezone: string, now = new Date()): string {
  const at = new Date(iso);
  const day = (d: Date) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const sameDay = day(at) === day(now);
  return new Intl.DateTimeFormat('es-EC', {
    timeZone: timezone,
    ...(sameDay ? {} : { day: 'numeric', month: 'short' }),
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
}

const ROLE_LABELS: Record<string, string> = {
  CLIENT: 'Cliente',
  DRIVER: 'Chofer',
  SUPERVISOR: 'Supervisor',
  ADMIN: 'Administrador',
};

/** "Responsable": nombre si el servidor lo tiene; si no, el rol; si no, el sistema. */
export const actorLabel = (e: { actorName: string | null; actorRole: string | null }) =>
  e.actorName ?? (e.actorRole ? (ROLE_LABELS[e.actorRole] ?? e.actorRole) : 'Sistema');

export const orderLabel = orderRef;

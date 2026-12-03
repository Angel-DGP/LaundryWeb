import type {
  ReportOrderRow,
  ReportPunctuality,
  ReportStage,
} from '../../services/api/reportsApi';

// Lógica pura de la página de reportes: períodos, agrupación del gráfico y exportación.

export const REPORT_TIMEZONE = 'America/Guayaquil';

export type ReportPeriod = 'TODAY' | 'LAST_7' | 'LAST_30' | 'THIS_MONTH' | 'LAST_90' | 'CUSTOM';

export const PERIOD_LABELS: Record<ReportPeriod, string> = {
  TODAY: 'Hoy',
  LAST_7: 'Últimos 7 días',
  LAST_30: 'Últimos 30 días',
  THIS_MONTH: 'Este mes',
  LAST_90: 'Últimos 90 días',
  CUSTOM: 'Personalizado',
};

export const MAX_RANGE_DAYS = 366;
const DAY_MS = 86_400_000;

/** Fecha de hoy (AAAA-MM-DD) en la zona horaria de la operación. */
export function todayIn(timezone = REPORT_TIMEZONE, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysInRange(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
}

/** Rango de un período predefinido, terminando hoy. */
export function periodRange(period: Exclude<ReportPeriod, 'CUSTOM'>, today: string) {
  switch (period) {
    case 'TODAY':
      return { from: today, to: today };
    case 'LAST_7':
      return { from: addDays(today, -6), to: today };
    case 'THIS_MONTH':
      return { from: `${today.slice(0, 8)}01`, to: today };
    case 'LAST_90':
      return { from: addDays(today, -89), to: today };
    default:
      return { from: addDays(today, -29), to: today };
  }
}

/** Mensaje de error de un rango personalizado, o null si es válido. */
export function rangeError(from: string, to: string): string | null {
  if (!from || !to) return 'Elige la fecha inicial y la final.';
  if (from > to) return 'La fecha inicial no puede ser posterior a la final.';
  if (daysInRange(from, to) > MAX_RANGE_DAYS) return `El rango no puede superar ${MAX_RANGE_DAYS} días.`;
  return null;
}

const dayLabel = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('es-EC', { timeZone: 'UTC', ...options });

export function formatDate(date: string): string {
  return dayLabel(date, { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Serie para el gráfico. Hasta 31 días, una barra por día; más largo, una por semana
 * (empezando en la fecha inicial) para que las barras sigan siendo legibles.
 */
export function chartSeries(daily: { date: string; created: number; delivered: number }[]) {
  if (daily.length <= 31) {
    return daily.map((d) => ({
      label: dayLabel(d.date, { weekday: 'short', day: 'numeric' }),
      title: formatDate(d.date),
      created: d.created,
      delivered: d.delivered,
    }));
  }
  const weeks: { label: string; title: string; created: number; delivered: number }[] = [];
  for (let i = 0; i < daily.length; i += 7) {
    const chunk = daily.slice(i, i + 7);
    const first = chunk[0].date;
    const last = chunk[chunk.length - 1].date;
    weeks.push({
      label: dayLabel(first, { day: 'numeric', month: 'short' }),
      title: `${formatDate(first)} al ${formatDate(last)}`,
      created: chunk.reduce((n, d) => n + d.created, 0),
      delivered: chunk.reduce((n, d) => n + d.delivered, 0),
    });
  }
  return weeks;
}

export const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

/** Porcentaje a tiempo entre los tramos con franja; null si no hay con qué medir. */
export function onTimeRate(p: ReportPunctuality): number | null {
  const measured = p.onTime + p.late;
  return measured ? pct(p.onTime, measured) : null;
}

export const money = (value: number) =>
  `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const hours = (value: number | null) =>
  value === null ? 'Sin datos' : `${value.toLocaleString('en-US', { maximumFractionDigits: 1 })} h`;

export const STAGE_LABELS: Record<ReportStage, string> = {
  PAYMENT: 'Pago pendiente',
  PICKUP: 'En recogida',
  PLANT: 'En planta',
  DELIVERY: 'En entrega',
  DELIVERED: 'Entregadas',
  HELD: 'Retenidas por incidencia',
  CANCELLED: 'Canceladas',
};

export const STAGE_ORDER: ReportStage[] = [
  'PAYMENT',
  'PICKUP',
  'PLANT',
  'DELIVERY',
  'DELIVERED',
  'HELD',
  'CANCELLED',
];

export const SEVERITY_LABELS: Record<string, string> = {
  LOW: 'Baja',
  MEDIUM: 'Media',
  HIGH: 'Alta',
  CRITICAL: 'Crítica',
};

export const MODE_SHORT_LABELS: Record<string, string> = {
  HOME_HOME: 'Domicilio completo',
  HOME_STORE: 'Retiro en sede',
};

const STATUS_LABELS: Record<string, string> = {
  PAYMENT_PENDING: 'Pago pendiente',
  CONFIRMED: 'Confirmada',
  PICKUP_ASSIGNED: 'Recogida asignada',
  HEADING_TO_PICKUP: 'Chofer hacia recogida',
  ARRIVED_FOR_PICKUP: 'Chofer en domicilio',
  PICKED_UP: 'Prendas recogidas',
  HEADING_TO_FACILITY: 'Camino a planta',
  AT_FACILITY: 'Recibida en planta',
  WEIGHING: 'En pesaje',
  INSPECTION: 'Inspección',
  PRICING_PENDING: 'Precio pendiente',
  CUSTOMER_APPROVAL_PENDING: 'Aprobación pendiente',
  IN_PROCESS: 'En procesamiento',
  QUALITY_CONTROL: 'Control de calidad',
  READY_FOR_DELIVERY: 'Lista para entrega',
  READY_FOR_PICKUP: 'Lista para retiro',
  DELIVERY_ASSIGNED: 'Entrega asignada',
  OUT_FOR_DELIVERY: 'En reparto',
  ARRIVED_FOR_DELIVERY: 'Chofer en entrega',
  DELIVERED: 'Entregada',
  COMPLETED: 'Completada',
  INCIDENT: 'Incidencia',
  CANCELLED: 'Cancelada',
};

const PAYMENT_LABELS: Record<string, string> = {
  PENDING_AMOUNT: 'Importe por definir',
  PENDING: 'Pendiente',
  PAID: 'Pagado',
  FAILED: 'Fallido',
  REFUNDED: 'Reembolsado',
  PARTIALLY_REFUNDED: 'Reembolso parcial',
};

const PRICING_LABELS: Record<string, string> = {
  ESTIMATED: 'Estimado',
  PENDING_WEIGHT: 'Pendiente de pesaje',
  CALCULATED: 'Calculado',
  ADJUSTMENT_PENDING: 'Ajuste pendiente',
  FINAL: 'Final',
};

const localDateTime = (iso: string, timezone: string) =>
  new Intl.DateTimeFormat('es-EC', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));

// Comillas siempre: nombres con comas o comillas no rompen las columnas.
const cell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;

/** CSV de las solicitudes del rango, con BOM para que Excel respete los acentos. */
export function ordersCsv(rows: ReportOrderRow[], timezone: string): string {
  const header = [
    'Solicitud',
    'Fecha de creación',
    'Cliente',
    'Sede',
    'Modalidad',
    'Estado',
    'Precio',
    'Pago',
    'Total',
    'Entregada',
  ];
  const lines = rows.map((o) =>
    [
      `SOL-${String(o.number).padStart(4, '0')}`,
      localDateTime(o.createdAt, timezone),
      o.customerName,
      o.facilityName,
      MODE_SHORT_LABELS[o.mode] ?? o.mode,
      STATUS_LABELS[o.status] ?? o.status,
      PRICING_LABELS[o.pricingStatus] ?? o.pricingStatus,
      PAYMENT_LABELS[o.paymentStatus] ?? o.paymentStatus,
      o.total.toFixed(2),
      o.deliveredAt ? localDateTime(o.deliveredAt, timezone) : '',
    ]
      .map(cell)
      .join(','),
  );
  return `﻿${[header.map(cell).join(','), ...lines].join('\r\n')}`;
}

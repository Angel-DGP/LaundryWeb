import { apiRequest } from './apiConfig';
import { session } from '../auth/session';

// --- REPORTES (/reports) ---
// El servidor calcula todo; el supervisor recibe siempre su sede.

export type ReportStage =
  | 'PAYMENT'
  | 'PICKUP'
  | 'PLANT'
  | 'DELIVERY'
  | 'DELIVERED'
  | 'HELD'
  | 'CANCELLED';

export interface ReportPunctuality {
  completed: number;
  onTime: number;
  late: number;
  withoutSlot: number;
}

export interface ReportSummary {
  range: { from: string; to: string; timezone: string };
  facilityId: string | null;
  generatedAt: string;
  orders: {
    total: number;
    delivered: number;
    cancelled: number;
    held: number;
    inProgress: number;
    byStage: Record<ReportStage, number>;
    byMode: Record<string, number>;
    daily: { date: string; created: number; delivered: number }[];
  };
  punctuality: {
    pickup: ReportPunctuality;
    delivery: ReportPunctuality;
    overdueNow: { pickup: number; delivery: number };
    averageCycleHours: number | null;
  };
  revenue: {
    paidOrders: number;
    collected: number;
    refunds: number;
    net: number;
    averageTicket: number;
    discounts: number;
    logisticsFees: number;
    tax: number;
    unpaid: { orders: number; amount: number };
    pendingAmount: number;
  };
  incidents: {
    total: number;
    open: number;
    resolved: number;
    bySeverity: Record<string, number>;
    ordersWithIncidents: number;
    averageResolutionHours: number | null;
  };
  plant: { weighedOrders: number; weighedLb: number; averagePlantHours: number | null };
  customers: { active: number; firstTime: number; returning: number };
  current: {
    inPlant: number;
    pendingWeighing: number;
    adjustmentsPending: number;
    chargesPending: { count: number; amount: number };
  };
  byFacility: {
    facilityId: string;
    name: string;
    orders: number;
    delivered: number;
    cancelled: number;
    collected: number;
  }[];
}

export interface ReportOrderRow {
  number: number;
  createdAt: string;
  customerName: string;
  facilityName: string;
  mode: string;
  status: string;
  pricingStatus: string;
  paymentStatus: string;
  total: number;
  deliveredAt: string | null;
}

export interface ReportOrdersResponse {
  range: { from: string; to: string; timezone: string };
  truncated: boolean;
  rows: ReportOrderRow[];
}

export interface ReportQuery {
  // Sin fechas el servidor usa los últimos 30 días en la zona horaria de la política.
  from?: string;
  to?: string;
  facilityId?: string;
}

function query(params: ReportQuery) {
  const search = new URLSearchParams();
  if (params.from) search.set('from', params.from);
  if (params.to) search.set('to', params.to);
  if (params.facilityId) search.set('facilityId', params.facilityId);
  return search.toString();
}

export function getReportSummary(params: ReportQuery): Promise<ReportSummary> {
  return apiRequest<ReportSummary>(`/reports/summary?${query(params)}`, {
    method: 'GET',
    token: session.getToken(),
  });
}

// --- ESTADO OPERATIVO ACTUAL (/reports/live) ---

export type DriverState = 'AVAILABLE' | 'ON_SERVICE' | 'BREAK' | 'OFFLINE';

export interface ReportQueue {
  count: number;
  first: { id: string; number: number }[];
}

export interface ReportLive {
  facilityId: string | null;
  generatedAt: string;
  timezone: string;
  date: string;
  open: {
    byStage: Partial<Record<ReportStage, number>>;
    byStatus: Record<string, number>;
    queues: { pickup: ReportQueue; delivery: ReportQueue };
  };
  facilities: {
    facilityId: string;
    name: string;
    active: boolean;
    // Capacidad de recepción diaria en kg; null si la sede no la tiene configurada.
    capacityKg: number | null;
    receivedOrders: number;
    unweighedOrders: number;
    receivedKg: number;
  }[];
  fleet: { total: number; byStatus: Record<DriverState, number> };
  recent: {
    id: string;
    at: string;
    status: string;
    title: string;
    description: string | null;
    orderId: string;
    orderNumber: number;
    facilityName: string;
    actorName: string | null;
    actorRole: string | null;
  }[];
}

export function getReportLive(facilityId?: string): Promise<ReportLive> {
  const search = facilityId ? `?facilityId=${encodeURIComponent(facilityId)}` : '';
  return apiRequest<ReportLive>(`/reports/live${search}`, {
    method: 'GET',
    token: session.getToken(),
  });
}

export function getReportOrders(params: ReportQuery): Promise<ReportOrdersResponse> {
  return apiRequest<ReportOrdersResponse>(`/reports/orders?${query(params)}`, {
    method: 'GET',
    token: session.getToken(),
  });
}

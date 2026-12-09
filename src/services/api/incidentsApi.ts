import { useEffect, useState } from 'react';
import { ApiError, apiRequest, apiUrl, renewToken } from './apiConfig';
import { session } from '../auth/session';
import { getOrder, type BackendOrderDetail } from './ordersApi';

// Incidencias del servidor (/incidents). El servidor es la única fuente de verdad: crear,
// pasar a revisión, resolver y cerrar se hace aquí. Al resolver una incidencia que retuvo la
// solicitud, el servidor la devuelve al estado en que estaba (previousStatus).

export type ServerIncidentStatus = 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'CLOSED';
export type ServerIncidentSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface ServerIncidentPhoto {
  id: string;
  incidentId?: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface ServerIncidentAdjustment {
  id: string;
  type: string;
  customerMessage: string;
  amountDifference: string | number;
  status: string;
  createdAt: string;
}

export interface ServerIncident {
  id: string;
  orderId: string;
  driverId?: string | null;
  type: string;
  severity: ServerIncidentSeverity;
  status: ServerIncidentStatus;
  description: string;
  resolution?: string | null;
  previousStatus?: string | null;
  evidenceRefs?: string[];
  photos?: ServerIncidentPhoto[];
  adjustments?: ServerIncidentAdjustment[];
  createdById?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
}

export interface ApplyIncidentAdjustmentPayload {
  expectedVersion: number;
  discountAmount?: number;
  itemChanges?: { orderItemId: string; newQuantity: number }[];
  removeExtraIds?: string[];
  internalReason: string;
  customerMessage: string;
}

export interface ApplyIncidentAdjustmentResponse {
  incident: ServerIncident;
  order: BackendOrderDetail;
  refundAmount: string;
}

/** Datos de la solicitud que el listado de incidencias no trae. */
export interface IncidentOrderRef {
  trackingNumber: string;
  customerName: string;
}

export interface CreateIncidentPayload {
  orderId: string;
  type: string;
  severity: ServerIncidentSeverity;
  description: string;
  holdOrder?: boolean;
}

const request = <T>(path: string, method: string, body?: unknown) =>
  apiRequest<T>(path, {
    method,
    token: session.getToken(),
    body: body === undefined ? undefined : JSON.stringify(body),
  });

export async function listIncidents(): Promise<ServerIncident[]> {
  const rows = await request<ServerIncident[] | { data?: ServerIncident[] }>('/incidents', 'GET');
  return Array.isArray(rows) ? rows : (rows?.data ?? []);
}

export const createIncident = (payload: CreateIncidentPayload) =>
  request<ServerIncident>('/incidents', 'POST', payload);

export const setIncidentStatus = (
  id: string,
  status: Exclude<ServerIncidentStatus, 'OPEN'>,
  resolution?: string,
) =>
  request<ServerIncident>(`/incidents/${id}/status`, 'POST', {
    status,
    ...(resolution ? { resolution } : {}),
  });

export async function uploadIncidentPhoto(
  incidentId: string,
  file: File,
): Promise<ServerIncidentPhoto> {
  const send = (token: string | null) => {
    const formData = new FormData();
    formData.append('file', file);
    return fetch(`${apiUrl}/incidents/${incidentId}/photos`, {
      method: 'POST',
      headers: token ? { authorization: `Bearer ${token}` } : undefined,
      body: formData,
    });
  };
  let response: Response;
  try {
    const token = session.getToken();
    response = await send(token);
    if (response.status === 401 && token) {
      const renewed = await renewToken();
      if (renewed) response = await send(renewed);
    }
  } catch {
    throw new ApiError('No se pudo conectar con el servidor.', 0);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = Array.isArray(body?.message)
      ? body.message.join(' ')
      : (body?.message ?? 'No se pudo subir la foto de la incidencia.');
    throw new ApiError(message, response.status);
  }
  return body as ServerIncidentPhoto;
}

export async function fetchIncidentPhotoUrl(
  incidentId: string,
  photoId: string,
): Promise<string> {
  const send = (token: string | null) =>
    fetch(`${apiUrl}/incidents/${incidentId}/photos/${photoId}`, {
      headers: token ? { authorization: `Bearer ${token}` } : undefined,
      cache: 'no-store',
    });
  let response: Response;
  try {
    const token = session.getToken();
    response = await send(token);
    if (response.status === 401 && token) {
      const renewed = await renewToken();
      if (renewed) response = await send(renewed);
    }
  } catch {
    throw new ApiError('No se pudo conectar con el servidor.', 0);
  }
  if (!response.ok) {
    throw new ApiError('No se pudo cargar la foto.', response.status);
  }
  return URL.createObjectURL(await response.blob());
}

export const applyIncidentAdjustment = (
  incidentId: string,
  payload: ApplyIncidentAdjustmentPayload,
) =>
  request<ApplyIncidentAdjustmentResponse>(
    `/incidents/${incidentId}/apply-adjustment`,
    'POST',
    payload,
  );

// ---- Reglas de presentación

export const INCIDENT_STATUS_LABEL: Record<ServerIncidentStatus, string> = {
  OPEN: 'Abierta',
  IN_REVIEW: 'En revisión',
  RESOLVED: 'Resuelta',
  CLOSED: 'Cerrada',
};

export const INCIDENT_SEVERITY_LABEL: Record<ServerIncidentSeverity, string> = {
  LOW: 'Baja',
  MEDIUM: 'Media',
  HIGH: 'Alta',
  CRITICAL: 'Crítica',
};

export const INCIDENT_TYPE_LABEL: Record<string, string> = {
  FAILED_PICKUP: 'Recogida fallida',
  FAILED_DELIVERY: 'Entrega fallida',
  MANCHA_PERSISTENTE: 'Mancha persistente',
  PRENDA_DANADA: 'Prenda dañada',
  PERDIDA_PARCIAL: 'Pérdida o discrepancia de prendas',
  DIRECCION_ERRONEA: 'Dirección errónea o inaccesible',
  CLIENTE_AUSENTE: 'Cliente ausente',
  RETRASO_OPERACIONAL: 'Retraso operacional',
  OTRO: 'Otro motivo',
};

export const incidentTypeLabel = (type: string) => INCIDENT_TYPE_LABEL[type] ?? type;

/** Incidencia que todavía requiere gestión. */
export const isIncidentActive = (i: Pick<ServerIncident, 'status'>) =>
  i.status === 'OPEN' || i.status === 'IN_REVIEW';

/**
 * La recogida fallida se resuelve reprogramando o cancelando desde el detalle de la solicitud;
 * resolverla aquí liberaría el pedido sin nueva franja de recogida.
 */
export const resolvesFromOrderDetail = (i: Pick<ServerIncident, 'type'>) =>
  i.type === 'FAILED_PICKUP';

/** Siguientes estados que el personal puede aplicar (mismas reglas que el servidor). */
export const nextIncidentStatuses = (
  status: ServerIncidentStatus,
): Exclude<ServerIncidentStatus, 'OPEN'>[] =>
  status === 'OPEN' ? ['IN_REVIEW', 'RESOLVED'] : status === 'IN_REVIEW' ? ['RESOLVED'] : status === 'RESOLVED' ? ['CLOSED'] : [];

// ---- Caché compartida (pantalla, sidebar y header ven la misma lista)

type Snapshot = {
  incidents: ServerIncident[];
  state: 'idle' | 'loading' | 'ready' | 'error';
  error?: string;
};

let snapshot: Snapshot = { incidents: [], state: 'idle' };
let inflight: Promise<void> | null = null;
const listeners = new Set<(s: Snapshot) => void>();

const publish = (next: Snapshot) => {
  snapshot = next;
  listeners.forEach((l) => l(snapshot));
};

export function refreshIncidents(): Promise<void> {
  if (inflight) return inflight;
  publish({ ...snapshot, state: snapshot.state === 'ready' ? 'ready' : 'loading' });
  inflight = listIncidents()
    .then((incidents) => publish({ incidents, state: 'ready' }))
    .catch((err: unknown) =>
      publish({
        ...snapshot,
        state: 'error',
        error: err instanceof Error ? err.message : 'No se pudieron cargar las incidencias.',
      }),
    )
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Sustituye o agrega una incidencia devuelta por el servidor sin recargar toda la lista. */
export function upsertIncident(incident: ServerIncident) {
  const rest = snapshot.incidents.filter((i) => i.id !== incident.id);
  publish({ ...snapshot, incidents: [incident, ...rest].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
}

/** Solo para pruebas. */
export function resetIncidentsCache() {
  snapshot = { incidents: [], state: 'idle' };
  inflight = null;
}

export function useServerIncidents() {
  const [state, setState] = useState(snapshot);
  useEffect(() => {
    listeners.add(setState);
    setState(snapshot);
    if (snapshot.state === 'idle') void refreshIncidents();
    return () => {
      listeners.delete(setState);
    };
  }, []);
  return { ...state, refresh: refreshIncidents };
}

// ---- Referencias de solicitud (número y cliente)

const orderRefs = new Map<string, Promise<IncidentOrderRef | null>>();

export function fetchIncidentOrderRef(orderId: string): Promise<IncidentOrderRef | null> {
  let pending = orderRefs.get(orderId);
  if (!pending) {
    pending = getOrder(orderId)
      .then((o) => ({
        trackingNumber: `SOL-${String(o.number).padStart(4, '0')}`,
        customerName:
          (o as unknown as { customer?: { user?: { name?: string } } }).customer?.user?.name ??
          'Cliente',
      }))
      .catch(() => {
        orderRefs.delete(orderId);
        return null;
      });
    orderRefs.set(orderId, pending);
  }
  return pending;
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { useOrderStatusRealtime } from '../../hooks/useOrderStatusRealtime';
import { listKyc } from '../../services/api/kycApi';
import {
  getReportLive,
  getReportSummary,
  type ReportLive,
  type ReportSummary,
} from '../../services/api/reportsApi';
import { useServerIncidents, isIncidentActive } from '../../services/api/incidentsApi';

export interface Source<T> {
  data: T | null;
  /** Primera carga en curso: todavía no hay nada que mostrar. */
  loading: boolean;
  /** Última consulta fallida; si hay `data`, es la última válida (desactualizada). */
  error: string | null;
  /** Instante de la última consulta exitosa. */
  updatedAt: number | null;
}

const empty = <T,>(): Source<T> => ({ data: null, loading: true, error: null, updatedAt: null });

const errorText = (e: unknown) =>
  e instanceof Error && e.message ? e.message : 'No se pudo consultar el servidor.';

// Si la pestaña vuelve a primer plano y los datos tienen más de este tiempo, se recargan.
const STALE_AFTER_MS = 60_000;

/** Carga una fuente y conserva el último valor válido si una recarga falla. */
function useSource<T>(load: () => Promise<T>, key: string, enabled = true) {
  const [state, setState] = useState<Source<T>>(empty);
  const loader = useRef(load);
  loader.current = load;
  const request = useRef(0);

  const reload = useCallback(() => {
    if (!enabled) return Promise.resolve();
    const id = ++request.current;
    return loader
      .current()
      .then((data) => {
        if (id === request.current)
          setState({ data, loading: false, error: null, updatedAt: Date.now() });
      })
      .catch((e: unknown) => {
        if (id === request.current)
          setState((prev) => ({ ...prev, loading: false, error: errorText(e) }));
      });
  }, [enabled]);

  useEffect(() => {
    // Cambiar de alcance (sede) descarta lo anterior: no se mezclan datos de dos sedes.
    setState(empty());
    void reload();
    return () => {
      request.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reload]);

  return { state, reload };
}

export function useDashboardData(facilityId: string, isAdmin: boolean) {
  const scope = facilityId || undefined;
  // Sin fechas, el servidor entrega los últimos 30 días en la zona horaria de la política.
  const summary = useSource<ReportSummary>(() => getReportSummary({ facilityId: scope }), `s:${facilityId}`);
  const live = useSource<ReportLive>(() => getReportLive(scope), `l:${facilityId}`);
  const kyc = useSource<number>(
    () => listKyc('PENDING').then((list) => list.length),
    'kyc',
    isAdmin,
  );
  const incidents = useServerIncidents();

  const reloadAll = () =>
    Promise.all([summary.reload(), live.reload(), kyc.reload(), incidents.refresh()]).then(() => undefined);
  const reloadRef = useRef(reloadAll);
  reloadRef.current = reloadAll;

  // El servidor avisa los cambios de estado, asignación y agenda de las solicitudes.
  useOrderStatusRealtime(() => void reloadRef.current());

  // Los cambios que no avisa el socket (flota, carga) se ven al volver a la pestaña.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const at = Math.min(summary.state.updatedAt ?? 0, live.state.updatedAt ?? 0);
      if (Date.now() - at > STALE_AFTER_MS) void reloadRef.current();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [summary.state.updatedAt, live.state.updatedAt]);

  const activeIncidents =
    incidents.state === 'ready' ? incidents.incidents.filter(isIncidentActive).length : null;

  return {
    summary: summary.state,
    live: live.state,
    kyc: isAdmin ? kyc.state : null,
    incidents: {
      count: activeIncidents,
      loading: incidents.state === 'idle' || incidents.state === 'loading',
      error: incidents.state === 'error' ? (incidents.error ?? 'No se pudieron cargar las incidencias.') : null,
    },
    reload: reloadAll,
  };
}

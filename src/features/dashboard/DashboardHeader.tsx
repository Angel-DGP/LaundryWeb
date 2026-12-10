import { useNavigate } from 'react-router-dom';
import { RefreshCw, Send } from 'lucide-react';
import { btnPrimary, field, focusRing } from '../../shared/ui/controls';

const time = (at: number, timezone?: string) =>
  new Intl.DateTimeFormat('es-EC', {
    ...(timezone ? { timeZone: timezone } : {}),
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(at));

/**
 * Título y subtítulo viven en el header de la aplicación; aquí van el alcance, el estado de
 * la información y la acción principal. "Actualizado" solo aparece tras una consulta exitosa.
 */
export function DashboardHeader({
  isAdmin,
  facilities,
  facilityId,
  onFacilityChange,
  updatedAt,
  stale,
  loading,
  timezone,
  onRefresh,
}: {
  isAdmin: boolean;
  facilities: { id: string; name: string }[];
  facilityId: string;
  onFacilityChange: (id: string) => void;
  /** Instante de la consulta más antigua entre las fuentes; null si aún no hay ninguna. */
  updatedAt: number | null;
  /** Alguna fuente falló en su última consulta. */
  stale: boolean;
  loading: boolean;
  timezone?: string;
  onRefresh: () => void;
}) {
  const navigate = useNavigate();

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
        {isAdmin ? (
          <div className="block text-xs font-semibold text-slate-600">
            <label htmlFor="dashboard-facility">Sede</label>
            <select
              id="dashboard-facility"
              value={facilityId}
              onChange={(e) => onFacilityChange(e.target.value)}
              className={`${field} !mt-1 w-56`}
            >
              <option value="">Todas las sedes</option>
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <p className="text-[13px] text-subtle">Solo tu sede</p>
        )}
        <p className="pb-2.5 text-[13px] text-subtle" aria-live="polite">
          {updatedAt === null
            ? loading
              ? 'Consultando datos'
              : 'Sin datos todavía'
            : stale
              ? `Datos desactualizados desde las ${time(updatedAt, timezone)}`
              : `Datos actualizados a las ${time(updatedAt, timezone)}`}
        </p>
      </div>
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Actualizar datos"
          title="Actualizar datos"
          className={`flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-primary ${focusRing}`}
        >
          <RefreshCw className="h-4 w-4" aria-hidden />
        </button>
        <button type="button" onClick={() => navigate('/operations/dispatch')} className={btnPrimary}>
          <Send className="h-3.5 w-3.5" aria-hidden />
          Consola de despacho
        </button>
      </div>
    </div>
  );
}

import { Info } from 'lucide-react';
import { btnSecondary } from '../../../shared/ui/controls';
import {
  availabilityLabels,
  availabilityTone,
  type Availability,
  occupancy,
} from './scheduleModel';
import type { Slot } from '../../../services/api/slotsApi';

export function ScheduleSummary({
  items,
  scope,
}: {
  items: { label: string; value: number | string }[];
  scope: string;
}) {
  return (
    <div>
      <dl
        className={`grid grid-cols-2 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-slate-50/60 ${items.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-4'}`}
      >
        {items.map((item) => (
          <div key={item.label} className="px-4 py-3">
            <dt className="text-xs text-slate-500">{item.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-ink">
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-slate-500">{scope}</p>
    </div>
  );
}
export function ScheduleSkeleton() {
  return (
    <div
      role="status"
      aria-label="Cargando horarios"
      className="space-y-3 py-2 motion-safe:animate-pulse"
    >
      <div className="h-20 rounded-xl bg-slate-100" />
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="grid h-14 grid-cols-8 gap-2">
          {Array.from({ length: 8 }, (_, j) => (
            <span key={j} className="rounded-lg bg-slate-100" />
          ))}
        </div>
      ))}
    </div>
  );
}
export function ScheduleError({
  message,
  title,
  retry,
}: {
  message: string;
  title: string;
  retry(): void;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900"
    >
      <p className="font-semibold">{title}</p>
      <p className="mt-1">{message}</p>
      <button type="button" className={`${btnSecondary} mt-3`} onClick={retry}>
        Reintentar
      </button>
    </div>
  );
}
export function OccupancyBar({ slot }: { slot: Slot }) {
  const value = occupancy(slot);
  return (
    <div className="space-y-1">
      <div
        role="progressbar"
        aria-label="Ocupación"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        className="h-1.5 overflow-hidden rounded-full bg-slate-200/70"
      >
        <div
          className={`h-full rounded-full ${!slot.active ? 'bg-slate-400' : value >= 100 ? 'bg-rose-500' : value > 0 ? 'bg-amber-500' : 'bg-emerald-500'}`}
          style={{ width: `${value}%` }}
        />
      </div>
      <span className="text-xs text-slate-500">{value}% de ocupación</span>
    </div>
  );
}
export function ScheduleLegend() {
  return (
    <div
      aria-label="Estados de disponibilidad"
      className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-600"
    >
      {(Object.keys(availabilityLabels) as Availability[]).map((key) => (
        <span key={key} className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className={`size-2.5 rounded-sm border ${availabilityTone[key]}`}
          />
          {availabilityLabels[key]}
        </span>
      ))}
      <span>— Sin franja</span>
    </div>
  );
}
export function ScheduleRules() {
  return (
    <details className="border-t border-slate-200 px-5 py-4 text-sm text-slate-600">
      <summary className="cursor-pointer rounded-lg font-medium text-ink focus-visible:outline-2 focus-visible:outline-primary">
        <Info className="mr-2 inline size-4 text-primary" aria-hidden />
        Reglas de disponibilidad
        <span className="ml-3 hidden text-xs font-normal text-slate-500 sm:inline">
          Cómo funcionan los cupos y reservas
        </span>
      </summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-xs leading-relaxed">
        <li>
          Cada solicitud ocupa un cupo de la franja seleccionada y lo libera
          cuando corresponde según el flujo de cancelación.
        </li>
        <li>
          Las franjas completas no se pueden reservar; las inactivas no se
          ofrecen al cliente.
        </li>
        <li>
          La capacidad no puede reducirse por debajo de los cupos reservados.
        </li>
        <li>
          El servidor genera los próximos 28 días y revisa la agenda cada hora.
        </li>
        <li>
          Los cambios de plantilla solo afectan futuras generaciones; no
          modifican franjas existentes ni reservas.
        </li>
      </ul>
    </details>
  );
}

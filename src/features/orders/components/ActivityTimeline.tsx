import { useState } from 'react';
import { Code2 } from 'lucide-react';
import type { Order } from '../../../types';
import { btnSecondarySm, field } from '../../../shared/ui/controls';
import {
  groupActivity,
  presentEventLabel,
  eventTime,
} from '../model/requestPresentation';
import { formatActor } from '../model/orderDisplay';

export function ActivityTimeline({
  order,
  timezone,
}: {
  order: Order;
  timezone: string;
}) {
  const [technical, setTechnical] = useState(false);
  const [phase, setPhase] = useState('all');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const groups = groupActivity(order.timeline, timezone);
  const phases = [...new Set(groups.map((g) => g.phase))];
  const shown = groups.filter((g) => phase === 'all' || phase === g.phase);
  const mostRecent = groups.at(-1)?.key;
  return (
    <section
      aria-label="Historial de actividad"
      className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-ink">
            Historial de actividad
          </h2>
          <p className="mt-1 text-xs text-subtle">
            {order.timeline.length} eventos registrados
          </p>
        </div>
        <button
          type="button"
          className={btnSecondarySm}
          onClick={() => setTechnical((v) => !v)}
          aria-pressed={technical}
        >
          <Code2 size={13} aria-hidden />
          {technical ? 'Ocultar códigos' : 'Ver códigos técnicos'}
        </button>
      </div>
      {phases.length > 1 && (
        <label className="mt-4 block max-w-xs text-xs font-medium text-subtle">
          Filtrar por etapa
          <select
            className={field}
            value={phase}
            onChange={(e) => setPhase(e.target.value)}
          >
            <option value="all">Todas las etapas</option>
            {phases.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
      )}
      {groups.length > 2 && (
        <div className="mt-3 flex gap-3 text-xs">
          <button
            type="button"
            className="text-primary hover:underline"
            onClick={() =>
              setExpanded(Object.fromEntries(groups.map((g) => [g.key, true])))
            }
          >
            Expandir todos
          </button>
          <button
            type="button"
            className="text-subtle hover:underline"
            onClick={() =>
              setExpanded(Object.fromEntries(groups.map((g) => [g.key, false])))
            }
          >
            Contraer todos
          </button>
        </div>
      )}
      <div className="mt-4 divide-y divide-slate-100">
        {!shown.length && (
          <p className="py-4 text-sm text-subtle">
            No hay eventos para esta selección.
          </p>
        )}
        {shown.map((g) => (
          <details
            key={g.key}
            open={expanded[g.key] ?? g.key === mostRecent}
            onToggle={(e) => {
              const open = e.currentTarget.open;
              setExpanded((previous) =>
                previous[g.key] === open
                  ? previous
                  : { ...previous, [g.key]: open },
              );
            }}
            className="py-3"
          >
            <summary className="cursor-pointer text-sm font-semibold text-ink focus-visible:outline-primary">
              <span>{g.phase}</span>
              <span className="ml-2 text-xs font-normal text-subtle">
                {g.events.length} {g.events.length === 1 ? 'evento' : 'eventos'}{' '}
                ·{' '}
                {g.date
                  ? new Intl.DateTimeFormat('es-EC', {
                      timeZone: 'UTC',
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    }).format(new Date(`${g.date}T12:00:00Z`))
                  : 'Fecha no disponible'}
              </span>
            </summary>
            <ol className="mt-4 ml-1 space-y-4 border-l border-slate-200 pl-4">
              {g.events.map((event) => {
                const actor = formatActor(event.userName, event.userRole);
                const label = presentEventLabel(event);
                return (
                  <li key={event.id} className="relative text-sm">
                    <span
                      aria-hidden
                      className="absolute -left-[1.3rem] top-1.5 size-2 rounded-full bg-slate-400 ring-4 ring-white"
                    />
                    <div className="flex flex-wrap items-start justify-between gap-1">
                      <p className="font-medium text-ink">{label}</p>
                      <time
                        dateTime={event.createdAt}
                        className="text-xs text-subtle tabular-nums"
                      >
                        {eventTime(event, timezone)}
                      </time>
                    </div>
                    <p className="mt-1 text-xs text-subtle">
                      {actor.name}
                      {actor.roleLabel ? ` · ${actor.roleLabel}` : ''}
                    </p>
                    {event.notes && (
                      <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600">
                        {event.notes}
                      </p>
                    )}
                    {technical && (
                      <p className="mt-2 break-all rounded-lg bg-slate-50 p-2 font-mono text-xs text-subtle">
                        ID: {event.id} · Código: {event.status}
                        <br />
                        Registro original: {event.label}
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          </details>
        ))}
      </div>
    </section>
  );
}

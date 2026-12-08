import { useState, type FormEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, List } from 'lucide-react';
import { addDays } from '../../../services/api/slotsApi';
import { btnSecondary, field, focusRing } from '../../../shared/ui/controls';
import {
  availabilityLabels,
  shortDate,
  startOfWeek,
  type Availability,
} from './scheduleModel';

export function ScheduleToolbar({
  from,
  to,
  week,
  today,
  view,
  status,
  onRange,
  onWeek,
  onView,
  onStatus,
}: {
  from: string;
  to: string;
  week: string;
  today: string;
  view: 'calendar' | 'list';
  status: Availability | 'all';
  onRange(from: string, to: string): void;
  onWeek(date: string): void;
  onView(view: 'calendar' | 'list'): void;
  onStatus(status: Availability | 'all'): void;
}) {
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [error, setError] = useState('');
  const apply = (event: FormEvent) => {
    event.preventDefault();
    if (!range?.from || !range.to || range.to < range.from) {
      setError(
        'Indica un rango válido; Hasta debe ser igual o posterior a Desde.',
      );
      return;
    }
    onRange(range.from, range.to);
    setRange(null);
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-200">
            <button
              type="button"
              aria-label="Semana anterior"
              className={`rounded-l-lg p-2 hover:bg-slate-50 ${focusRing}`}
              onClick={() => onWeek(addDays(week, -7))}
            >
              <ChevronLeft size={18} aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Semana siguiente"
              className={`rounded-r-lg border-l border-slate-200 p-2 hover:bg-slate-50 ${focusRing}`}
              onClick={() => onWeek(addDays(week, 7))}
            >
              <ChevronRight size={18} aria-hidden />
            </button>
          </div>
          <p className="text-sm font-semibold text-ink" aria-live="polite">
            {shortDate(week)} – {shortDate(addDays(week, 6))}
          </p>
          <button
            type="button"
            className={btnSecondary}
            onClick={() => onWeek(startOfWeek(today))}
          >
            Hoy
          </button>
          <button
            type="button"
            className={btnSecondary}
            aria-expanded={!!range}
            onClick={() => {
              setRange(range ? null : { from, to });
              setError('');
            }}
          >
            <CalendarDays size={15} aria-hidden />
            Rango de fechas
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-600">
            Estado
            <select
              className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm focus-visible:outline-primary"
              value={status}
              onChange={(e) => onStatus(e.target.value as Availability | 'all')}
            >
              <option value="all">Todos</option>
              {(Object.keys(availabilityLabels) as Availability[]).map(
                (key) => (
                  <option key={key} value={key}>
                    {availabilityLabels[key]}
                  </option>
                ),
              )}
            </select>
          </label>
          <div
            role="group"
            aria-label="Vista de agenda"
            className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
          >
            {(['calendar', 'list'] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={view === key}
                onClick={() => onView(key)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium ${view === key ? 'bg-white text-primary shadow-xs' : 'text-slate-500'} ${focusRing}`}
              >
                {key === 'calendar' ? (
                  <CalendarDays size={14} aria-hidden />
                ) : (
                  <List size={14} aria-hidden />
                )}
                {key === 'calendar' ? 'Calendario' : 'Lista'}
              </button>
            ))}
          </div>
        </div>
      </div>
      {range && (
        <form
          onSubmit={apply}
          className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
        >
          <label className="text-xs text-slate-600">
            Desde
            <input
              required
              type="date"
              className={field}
              value={range.from}
              onChange={(e) => setRange({ ...range, from: e.target.value })}
            />
          </label>
          <label className="text-xs text-slate-600">
            Hasta
            <input
              required
              type="date"
              min={range.from}
              className={field}
              value={range.to}
              onChange={(e) => setRange({ ...range, to: e.target.value })}
            />
          </label>
          <button type="submit" className={btnSecondary}>
            Aplicar rango
          </button>
          <button
            type="button"
            className={btnSecondary}
            onClick={() => setRange(null)}
          >
            Cancelar
          </button>
          <p className="basis-full text-xs text-slate-500">
            Los indicadores y la lista abarcan el rango completo. El calendario
            muestra una semana; las flechas consultan otra semana.
          </p>
          {error && (
            <p role="alert" className="text-xs text-rose-700">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}

import { Fragment, useId, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import {
  TablePagination,
  usePagination,
} from '../../../shared/ui/TablePagination';
import { focusRing, btnSecondary } from '../../../shared/ui/controls';
import {
  WEEKDAYS,
  formatSlotDate,
  type Slot,
  type SlotTemplate,
} from '../../../services/api/slotsApi';
import {
  availability,
  availabilityLabels,
  availabilityTone,
  availableSeats,
  longDate,
  timeRange,
  timeRanges,
} from './scheduleModel';
import { OccupancyBar } from './SchedulePrimitives';

const heading =
  'border-b border-slate-200 bg-slate-50 px-3 py-3 text-center text-xs font-medium text-slate-600';
const cell = `w-full rounded-lg border p-2.5 text-center transition-colors duration-150 hover:brightness-[0.97] ${focusRing}`;

function SlotActions({
  slot,
  onSelect,
}: {
  slot: Slot;
  onSelect(slot: Slot, intent?: 'toggle'): void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  return (
    <>
      <button
        type="button"
        ref={trigger}
        popoverTarget={id}
        aria-label={`Acciones ${slot.date} ${timeRange(slot)}`}
        className={`flex size-9 items-center justify-center rounded-lg hover:bg-slate-100 ${focusRing}`}
        onClick={() => {
          const rect = trigger.current!.getBoundingClientRect();
          setPosition({
            top:
              window.innerHeight - rect.bottom < 144
                ? Math.max(8, rect.top - 140)
                : rect.bottom + 4,
            left: Math.max(
              8,
              Math.min(rect.right - 180, window.innerWidth - 188),
            ),
          });
        }}
      >
        <MoreHorizontal size={18} aria-hidden />
      </button>
      <div
        id={id}
        ref={menu}
        popover="auto"
        style={{ ...position, position: 'fixed', margin: 0 }}
        aria-label="Acciones de la franja"
        className="w-44 rounded-xl border border-slate-200 bg-white p-1 text-slate-700 shadow-md"
      >
        {[
          'Ver detalle',
          'Modificar cupos',
          slot.active ? 'Desactivar' : 'Activar',
        ].map((label) => (
          <button
            key={label}
            type="button"
            className={`block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-50 ${focusRing}`}
            onClick={() => {
              menu.current?.hidePopover();
              trigger.current?.focus();
              onSelect(
                slot,
                label === 'Activar' || label === 'Desactivar'
                  ? 'toggle'
                  : undefined,
              );
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </>
  );
}

export function ScheduleCalendar({
  slots,
  days,
  today,
  selectedId,
  onSelect,
}: {
  slots: Slot[];
  days: string[];
  today: string;
  selectedId?: string;
  onSelect(slot: Slot): void;
}) {
  const ranges = timeRanges(slots);
  return (
    <div className="max-w-full overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full min-w-[760px] table-fixed border-collapse text-sm">
        <caption className="sr-only">Calendario semanal de franjas</caption>
        <thead>
          <tr>
            <th
              scope="col"
              className={`${heading} sticky left-0 z-10 w-32 text-left`}
            >
              Horario
            </th>
            {days.map((date, i) => (
              <th
                scope="col"
                key={date}
                className={`${heading} ${date === today ? 'bg-sky-50 text-primary' : ''}`}
              >
                <span className="block">{WEEKDAYS[i].short}</span>
                <span
                  className={`mt-1 inline-flex size-7 items-center justify-center rounded-full text-sm font-semibold ${date === today ? 'bg-primary text-white' : ''}`}
                >
                  {Number(date.slice(8))}
                </span>
                {date === today && <span className="sr-only">Hoy</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ranges.map((range) => (
            <tr
              key={timeRange(range)}
              className="border-b border-slate-100 last:border-0"
            >
              <th
                scope="row"
                className="sticky left-0 z-10 bg-white px-3 py-3 text-left text-xs font-medium tabular-nums text-slate-600"
              >
                {timeRange(range)}
              </th>
              {days.map((date) => {
                // Mantiene todos los registros, incluso si hay duplicados históricos del mismo horario.
                const matching = slots.filter(
                  (s) =>
                    s.date === date &&
                    s.startTime === range.startTime &&
                    s.endTime === range.endTime,
                );
                return (
                  <td key={date} className="px-1.5 py-2 align-top">
                    {matching.length ? (
                      <div className="space-y-1">
                        {matching.map((slot) => {
                          const status = availability(slot);
                          return (
                            <button
                              key={slot.id}
                              type="button"
                              onClick={() => onSelect(slot)}
                              aria-label={`${formatSlotDate(date)} ${timeRange(slot)}: ${availableSeats(slot)} de ${slot.capacity} disponibles, ${availabilityLabels[status]}, ${slot.reservedCount} reservados`}
                              aria-pressed={selectedId === slot.id}
                              className={`${cell} ${availabilityTone[status]} ${selectedId === slot.id ? 'ring-2 ring-primary ring-offset-1' : ''}`}
                            >
                              <span className="block font-semibold tabular-nums">
                                {availableSeats(slot)}{' '}
                                <span className="font-normal opacity-60">
                                  / {slot.capacity}
                                </span>
                              </span>
                              <span className="mt-0.5 block text-xs">
                                {availabilityLabels[status]}
                              </span>
                              {slot.reservedCount > 0 && (
                                <span className="mt-1 block text-xs">
                                  {slot.reservedCount}{' '}
                                  {slot.reservedCount === 1
                                    ? 'reservado'
                                    : 'reservados'}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <span
                        className="block py-4 text-center text-slate-300"
                        aria-label="Sin franja"
                      >
                        —
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ScheduleList({
  slots,
  resetKey,
  onSelect,
}: {
  slots: Slot[];
  resetKey: string;
  onSelect(slot: Slot, intent?: 'toggle'): void;
}) {
  const pages = usePagination(slots, resetKey);
  const dates = [...new Set(pages.rows.map((s) => s.date))];
  return (
    <div className="rounded-xl border border-slate-200">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
          <caption className="sr-only">Franjas horarias</caption>
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
              {[
                'Horario',
                'Cupos totales',
                'Reservados',
                'Disponibles',
                'Ocupación',
                'Estado',
                'Acciones',
              ].map((h) => (
                <th key={h} scope="col" className="px-4 py-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {dates.map((date) => (
              <Fragment key={date}>
                <tr>
                  <th
                    scope="rowgroup"
                    colSpan={7}
                    className="border-y border-slate-100 bg-slate-50/60 px-4 py-2 text-xs font-semibold capitalize text-ink"
                  >
                    {longDate(date)}
                  </th>
                </tr>
                {pages.rows
                  .filter((s) => s.date === date)
                  .map((slot) => (
                    <tr
                      key={slot.id}
                      className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60"
                    >
                      <th
                        scope="row"
                        className="whitespace-nowrap px-4 py-3 font-medium tabular-nums"
                      >
                        {timeRange(slot)}
                      </th>
                      <td className="px-4 py-3 tabular-nums">
                        {slot.capacity}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {slot.reservedCount}
                      </td>
                      <td className="px-4 py-3 font-semibold tabular-nums">
                        {availableSeats(slot)}
                      </td>
                      <td className="min-w-32 px-4 py-3">
                        <OccupancyBar slot={slot} />
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-md border px-2 py-1 text-xs ${availabilityTone[availability(slot)]}`}
                        >
                          {availabilityLabels[availability(slot)]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <SlotActions slot={slot} onSelect={onSelect} />
                      </td>
                    </tr>
                  ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <TablePagination pagination={pages} label="franjas" />
    </div>
  );
}

export function WeeklyTemplateGrid({
  rows,
  onSelect,
  onCreate,
  selectedId,
}: {
  rows: SlotTemplate[];
  onSelect(row: SlotTemplate): void;
  onCreate(
    weekday: number,
    range: { startTime: string; endTime: string },
  ): void;
  selectedId?: string;
}) {
  return (
    <div className="max-w-full overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full min-w-[700px] table-fixed text-sm">
        <caption className="sr-only">Plantilla semanal</caption>
        <thead>
          <tr>
            <th
              className={`${heading} sticky left-0 z-10 w-32 text-left`}
              scope="col"
            >
              Horario
            </th>
            {WEEKDAYS.map((day) => (
              <th scope="col" key={day.value} className={heading}>
                {day.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {timeRanges(rows).map((range) => (
            <tr
              key={timeRange(range)}
              className="border-b border-slate-100 last:border-0"
            >
              <th
                scope="row"
                className="sticky left-0 z-10 bg-white px-3 py-3 text-left text-xs font-medium tabular-nums text-slate-600"
              >
                {timeRange(range)}
              </th>
              {WEEKDAYS.map((day) => {
                const matching = rows.filter(
                  (r) =>
                    r.weekday === day.value &&
                    r.startTime === range.startTime &&
                    r.endTime === range.endTime,
                );
                return (
                  <td key={day.value} className="px-1.5 py-2">
                    {matching.length ? (
                      <div className="space-y-1">
                        {matching.map((row) => (
                          <button
                            key={row.id}
                            type="button"
                            onClick={() => onSelect(row)}
                            aria-label={`${day.label} ${timeRange(row)}: ${row.capacity} cupos, ${row.active ? 'Activa' : 'Inactiva'}`}
                            aria-pressed={selectedId === row.id}
                            className={`${cell} ${row.active ? 'border-sky-200 bg-sky-50 text-primary' : 'border-slate-200 bg-slate-100 text-slate-600'} ${selectedId === row.id ? 'ring-2 ring-primary ring-offset-1' : ''}`}
                          >
                            <span className="block font-semibold tabular-nums">
                              {row.capacity}
                            </span>
                            <span className="text-xs">
                              {row.active ? 'Activa' : 'Inactiva'}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={`${cell} border-transparent text-slate-400 hover:bg-slate-50`}
                        aria-label={`Crear franja ${day.label} ${timeRange(range)}`}
                        onClick={() => onCreate(day.value, range)}
                      >
                        —
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ScheduleEmpty({
  template = false,
  onCreate,
}: {
  template?: boolean;
  onCreate(): void;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center">
      <p className="mx-auto max-w-lg px-4 text-sm text-slate-600">
        {template
          ? 'Esta sede todavía no tiene horarios recurrentes configurados para el tipo de tramo seleccionado.'
          : 'No existen franjas para el período seleccionado.'}
      </p>
      <button
        type="button"
        className={`${btnSecondary} mt-4`}
        onClick={onCreate}
      >
        {template ? 'Configurar horarios' : 'Crear una franja'}
      </button>
    </div>
  );
}

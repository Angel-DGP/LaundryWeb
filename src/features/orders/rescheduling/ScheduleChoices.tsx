import { useEffect, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { btnSecondarySm } from "../../../shared/ui/controls";
import type { Slot } from "../../../services/api/slotsApi";
import { dateOf, remaining, scheduleDate } from "./availability";

export function DateSelector({
  slots,
  value,
  onChange,
  today,
  disabled,
}: {
  slots: Slot[];
  value: string;
  onChange(date: string): void;
  today: string;
  disabled: boolean;
}) {
  const dates = [...new Set(slots.map(dateOf))];
  const [page, setPage] = useState(0);
  const selectedIndex = dates.indexOf(value);
  useEffect(() => {
    if (selectedIndex >= 0) setPage(Math.floor(selectedIndex / 6));
  }, [selectedIndex]);
  const currentPage = Math.min(
    page,
    Math.max(0, Math.ceil(dates.length / 6) - 1),
  );
  const visible = dates.slice(currentPage * 6, currentPage * 6 + 6);
  const month = visible[0]
    ? scheduleDate(visible[0], { month: "long", year: "numeric" })
    : "";
  const lastMonth = visible.at(-1)
    ? scheduleDate(visible.at(-1)!, { month: "long", year: "numeric" })
    : "";
  return (
    <fieldset disabled={disabled}>
      <legend className="text-sm font-semibold text-ink">
        Fecha disponible
      </legend>
      <div className="my-3 flex items-center justify-between gap-2">
        <p className="text-xs text-subtle first-letter:uppercase">
          {month}
          {month !== lastMonth ? ` – ${lastMonth}` : ""}
        </p>
        <div className="flex gap-1">
          <button
            type="button"
            className={btnSecondarySm}
            aria-label="Fechas anteriores"
            disabled={disabled || currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className={btnSecondarySm}
            aria-label="Fechas siguientes"
            disabled={disabled || (currentPage + 1) * 6 >= dates.length}
            onClick={() => setPage(currentPage + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {visible.map((date) => {
          const available = slots.some(
            (s) => dateOf(s) === date && remaining(s) > 0,
          );
          return (
            <label
              key={date}
              className={`relative rounded-xl border px-2 py-2.5 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary ${date === value ? "border-primary bg-primary-soft text-primary" : available ? "border-slate-200 bg-white text-ink hover:border-primary/50" : "border-slate-100 bg-slate-50 text-slate-400"} ${available && !disabled ? "cursor-pointer" : "cursor-not-allowed"}`}
            >
              <input
                className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                type="radio"
                name="replacement-date"
                value={date}
                checked={value === date}
                onChange={() => onChange(date)}
                disabled={disabled || !available}
                aria-label={scheduleDate(date)}
              />
              <span className="block text-xs capitalize">
                {scheduleDate(date, { weekday: "short" })}
              </span>
              <span className="mt-0.5 block text-lg font-bold tabular-nums">
                {scheduleDate(date, { day: "numeric" })}
              </span>
              <span className="mt-0.5 block h-4 text-[10px]">
                {date === today
                  ? value === date ? "Hoy · elegida" : "Hoy"
                  : value === date
                    ? "Seleccionada"
                    : !available
                      ? "Sin cupos"
                      : ""}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function TimeSlotSelector({
  slots,
  value,
  onChange,
  disabled,
}: {
  slots: Slot[];
  value: string;
  onChange(id: string): void;
  disabled: boolean;
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-3 text-sm font-semibold text-ink">
        Franjas horarias{" "}
        <span className="font-normal text-subtle">
          · {slots.filter((s) => remaining(s) > 0).length} {slots.filter((s) => remaining(s) > 0).length === 1 ? 'disponible' : 'disponibles'}
        </span>
      </legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {slots.map((slot) => {
          const count = remaining(slot),
            selected = value === slot.id;
          return (
            <label
              key={slot.id}
              className={`relative flex items-center gap-3 rounded-xl border p-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary ${selected ? "border-primary bg-primary-soft" : count ? "border-slate-200 bg-white hover:border-primary/50" : "border-slate-100 bg-slate-50 opacity-60"} ${count && !disabled ? "cursor-pointer" : "cursor-not-allowed"}`}
            >
              <input
                className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                type="radio"
                name="replacement-time"
                checked={selected}
                value={slot.id}
                onChange={() => onChange(slot.id)}
                disabled={disabled || count === 0}
                aria-label={`${slot.startTime} – ${slot.endTime}, ${count} ${count === 1 ? "cupo disponible" : "cupos disponibles"}`}
              />
              <Clock size={17} className="shrink-0 text-subtle" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-ink tabular-nums">
                  {slot.startTime} – {slot.endTime}
                </span>
                <span
                  className={`mt-1 block text-xs ${count === 1 ? "text-amber-700" : count ? "text-emerald-700" : "text-subtle"}`}
                >
                  {count === 0
                    ? "Sin cupos disponibles"
                    : count === 1
                      ? "Último cupo disponible"
                      : `${count} cupos disponibles`}
                </span>
              </span>
              <span
                className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${selected ? "border-primary bg-primary text-white" : "border-slate-300"}`}
                aria-hidden
              >
                {selected && <Check size={13} />}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

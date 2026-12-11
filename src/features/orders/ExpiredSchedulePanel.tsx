import { useState } from "react";
import { CalendarClock, Info } from "lucide-react";
import type { BackendOrderDetail } from "../../services/api/ordersApi";
import { btnPrimary } from "../../shared/ui/controls";
import {
  dateOf,
  previousSlot,
  scheduleDate,
} from "./rescheduling/availability";
import { ReschedulingModal } from "./rescheduling/ReschedulingModal";

export function ExpiredSchedulePanel({
  order,
  onChanged,
}: {
  order: BackendOrderDetail;
  onChanged(): Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const leg = order.scheduling?.expiredLegs[0];
  if (!order.scheduling?.requiresReschedule || !leg) return null;
  const label = leg === "INBOUND" ? "recogida" : "entrega";
  const previous = previousSlot(order, leg);
  return (
    <>
      <section
        aria-label="Horario vencido"
        className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
      >
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
            <CalendarClock size={18} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold text-ink">
              Reprogramación requerida
            </h2>
            <p className="mt-1 text-sm text-subtle">
              La franja de {label} ha finalizado. Selecciona un nuevo horario
              para continuar.
            </p>
          </div>
        </div>
        {previous && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-3 text-xs">
            <div>
              <p className="text-subtle">Horario de {label} vencido</p>
              <p className="mt-1 font-medium text-ink first-letter:uppercase">
                {scheduleDate(dateOf(previous))} · {previous.startTime} –{" "}
                {previous.endTime}
              </p>
            </div>
            <span className="text-amber-800">Vencido</span>
          </div>
        )}
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-xs text-subtle">
            <Info size={14} className="shrink-0" aria-hidden />
            El pago se conserva y puede verificarse.
          </p>
          <button
            type="button"
            className={btnPrimary}
            onClick={() => setOpen(true)}
          >
            Reprogramar {label}
          </button>
        </div>
      </section>
      {open && (
        <ReschedulingModal
          key={`${order.id}:${leg}`}
          order={order}
          leg={leg}
          onClose={() => setOpen(false)}
          onChanged={onChanged}
        />
      )}
    </>
  );
}

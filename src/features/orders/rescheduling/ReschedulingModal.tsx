import { useRef, useState } from "react";
import { CalendarClock, Info, LoaderCircle, RefreshCw } from "lucide-react";
import { useApp } from "../../../context/AppContext";
import { Modal } from "../../../shared/ui/Modal";
import {
  btnPrimary,
  btnSecondary,
  btnSecondarySm,
} from "../../../shared/ui/controls";
import { apiRequest, ApiError } from "../../../services/api/apiConfig";
import { session } from "../../../services/auth/session";
import type { BackendOrderDetail } from "../../../services/api/ordersApi";
import {
  dateOf,
  eligibleSlots,
  operationalTime,
  previousSlot,
  remaining,
  scheduleDate,
  type ScheduleLeg,
} from "./availability";
import { DateSelector, TimeSlotSelector } from "./ScheduleChoices";
import { useScheduleAvailability } from "./useScheduleAvailability";

export function ReschedulingModal({
  order,
  leg,
  onClose,
  onChanged,
}: {
  order: BackendOrderDetail;
  leg: ScheduleLeg;
  onClose(): void;
  onChanged(): Promise<void>;
}) {
  const { showToast } = useApp();
  const availability = useScheduleAvailability(order, leg);
  const { slots, date, selected, loading, error, load } = availability;
  const label = leg === "INBOUND" ? "recogida" : "entrega";
  const old = previousSlot(order, leg);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [saveError, setSaveError] = useState("");
  const [committed, setCommitted] = useState(false);
  const close = () => {
    if (!saving.current) onClose();
  };
  const confirm = async () => {
    if (saving.current || loading || error || (!selected && !committed)) return;
    saving.current = true;
    setBusy(true);
    setSaveError("");
    let accepted = committed;
    try {
      if (!committed && selected) {
        const inbound = previousSlot(order, "INBOUND");
        const pickupEnd = inbound
          ? `${dateOf(inbound)} ${inbound.endTime}`
          : "";
        if (
          !eligibleSlots(
            [selected],
            operationalTime(
              order.scheduling!.timezone,
              order.scheduling!.cutoffMinutes ?? 0,
            ),
            pickupEnd,
            leg,
          ).length
        ) {
          setSaveError(
            "El horario seleccionado ya no es elegible. Selecciona otra franja.",
          );
          await load();
          return;
        }
        await apiRequest(`/orders/${order.id}/reschedule`, {
          method: "PUT",
          token: session.getToken(),
          body: JSON.stringify({
            expectedVersion: order.version,
            leg,
            slotId: selected.id,
          }),
        });
        accepted = true;
        setCommitted(true);
      }
      await onChanged();
      onClose();
      showToast({
        type: "success",
        title: `${leg === "INBOUND" ? "Recogida" : "Entrega"} reprogramada correctamente`,
        message: selected
          ? `Nuevo horario: ${scheduleDate(dateOf(selected))} · ${selected.startTime} – ${selected.endTime}.`
          : "El horario se guardó y el pago se conserva.",
      });
    } catch (e) {
      setSaveError(
        accepted
          ? "El horario se guardó, pero no se pudo actualizar el detalle. Actualiza la solicitud antes de continuar."
          : e instanceof Error
            ? e.message
            : "No se pudo confirmar la reprogramación. Inténtalo de nuevo.",
      );
      if (!accepted && e instanceof ApiError && [409, 422].includes(e.status)) {
        availability.setSlotId("");
        await load();
        await onChanged().catch(() => {});
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const daySlots = slots.filter((s) => dateOf(s) === date);
  const available = slots.some((s) => remaining(s) > 0);
  return (
    <Modal
      title={`Reprogramar ${label}`}
      description="Selecciona una nueva fecha y franja disponible."
      onClose={close}
      closeDisabled={busy}
      respectReducedMotion
      trapFocus
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            className={btnSecondary}
            disabled={busy}
            onClick={close}
          >
            Cancelar
          </button>
          <button
            type="button"
            className={btnPrimary}
            disabled={busy || (!committed && (!selected || loading || !!error))}
            onClick={() => void confirm()}
          >
            {busy && (
              <LoaderCircle
                size={15}
                className="animate-spin motion-reduce:animate-none"
                aria-hidden
              />
            )}
            {busy
              ? "Reprogramando…"
              : committed
                ? "Actualizar solicitud"
                : "Confirmar reprogramación"}
          </button>
        </div>
      }
    >
      <div className="space-y-5 px-5 py-5 sm:px-6">
        {old && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-3 text-xs">
            <div>
              <p className="text-subtle">Horario anterior</p>
              <p className="mt-1 font-medium text-ink">
                {scheduleDate(dateOf(old), {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}{" "}
                · {old.startTime} – {old.endTime}
              </p>
            </div>
            <span className="shrink-0 text-amber-800">Vencido</span>
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-subtle">
            Disponibilidad de la agenda de la sede
          </p>
          <button
            type="button"
            className={btnSecondarySm}
            disabled={busy || loading || committed}
            onClick={() => void load()}
          >
            <RefreshCw size={13} aria-hidden />
            Actualizar horarios
          </button>
        </div>
        {saveError && (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
          >
            {saveError}
          </p>
        )}
        {loading ? (
          <div
            role="status"
            aria-label="Consultando horarios disponibles"
            className="space-y-4 motion-safe:animate-pulse"
          >
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="h-20 rounded-xl bg-slate-100" />
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="h-20 rounded-xl bg-slate-100" />
              ))}
            </div>
            <span className="sr-only">Consultando horarios disponibles...</span>
          </div>
        ) : error ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
          >
            <p>No se pudieron consultar los horarios disponibles.</p>
            <p className="mt-1 text-xs">{error}</p>
            <button
              type="button"
              className={`${btnSecondarySm} mt-3`}
              disabled={busy}
              onClick={() => void load()}
            >
              Reintentar consulta
            </button>
          </div>
        ) : (
          <>
            {slots.length > 0 && (
              <DateSelector
                slots={slots}
                value={date}
                onChange={availability.selectDate}
                today={availability.today}
                disabled={busy || committed}
              />
            )}
            {daySlots.length > 0 && (
              <TimeSlotSelector
                slots={daySlots}
                value={availability.slotId}
                onChange={availability.setSlotId}
                disabled={busy || committed}
              />
            )}
            {(!available || !daySlots.some((s) => remaining(s) > 0)) && (
              <div
                role="status"
                className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center"
              >
                <CalendarClock
                  size={22}
                  className="mx-auto mb-2 text-subtle"
                  aria-hidden
                />
                <p className="text-sm font-semibold text-ink">
                  {available
                    ? "No hay horarios disponibles para esta fecha"
                    : `No se encontraron franjas de ${label} disponibles`}
                </p>
                <p className="mt-1 text-xs text-subtle">
                  {available
                    ? "Selecciona otra fecha para consultar sus franjas."
                    : "Actualiza la consulta o revisa los cupos de la agenda de la sede."}
                </p>
              </div>
            )}
          </>
        )}
        {selected && !loading && !error && (
          <div
            role="status"
            aria-label="Resumen de selección"
            className="rounded-xl border border-primary/15 bg-primary-soft p-3.5"
          >
            <p className="text-xs text-subtle">Nuevo horario de {label}</p>
            <p className="mt-1 text-sm font-semibold text-ink first-letter:uppercase">
              {scheduleDate(dateOf(selected))}
            </p>
            <p className="mt-1 text-sm font-medium text-primary tabular-nums">
              {selected.startTime} – {selected.endTime}
            </p>
          </div>
        )}
        <p className="flex items-center gap-2 text-xs text-subtle">
          <Info size={14} className="shrink-0" aria-hidden />
          La reprogramación no modifica el pago.
        </p>
      </div>
    </Modal>
  );
}

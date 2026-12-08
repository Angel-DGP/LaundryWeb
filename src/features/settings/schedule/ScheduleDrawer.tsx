import { useState, type FormEvent } from 'react';
import { MotionConfig } from 'motion/react';
import { Modal } from '../../../shared/ui/Modal';
import { btnPrimary, btnSecondary, field } from '../../../shared/ui/controls';
import { ApiError } from '../../../services/api/apiConfig';
import {
  contextLabel,
  updateSlot,
  updateSlotTemplate,
  validateCapacity,
  weekdayLabel,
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
} from './scheduleModel';
import { OccupancyBar } from './SchedulePrimitives';

type Record = Slot | SlotTemplate;
export function ScheduleDrawer({
  record,
  facilityName,
  onClose,
  onSaved,
  refresh,
  initialActive,
}: {
  record: Record;
  facilityName: string;
  onClose(): void;
  onSaved(): void;
  refresh(): Promise<Record | undefined>;
  initialActive?: boolean;
}) {
  const [current, setCurrent] = useState(record);
  const [capacity, setCapacity] = useState(String(record.capacity));
  const [active, setActive] = useState(initialActive ?? record.active);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [saveError, setSaveError] = useState('');
  const isSlot = (row: Record): row is Slot => 'reservedCount' in row;
  const slot = isSlot(current) ? current : undefined;
  const dirty =
    Number(capacity) !== current.capacity || active !== current.active;
  const reviewUpdate = (updated: Record) => {
    setCurrent(updated);
    setError(
      validateCapacity(capacity, isSlot(updated) ? updated.reservedCount : 0),
    );
    setSaveError(
      'La franja cambió en el servidor. Revisa los datos actualizados y vuelve a guardar.',
    );
  };
  const close = () => {
    if (
      !busy &&
      (!dirty ||
        window.confirm('Tienes cambios sin guardar. ¿Quieres descartarlos?'))
    )
      onClose();
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const invalid = validateCapacity(capacity, slot?.reservedCount ?? 0);
    setError(invalid);
    if (invalid) return;
    setBusy(true);
    setSaveError('');
    try {
      const latest = await refresh();
      if (!latest) {
        setSaveError(
          'No fue posible verificar la franja en el servidor. No se guardaron cambios; vuelve a intentarlo.',
        );
        return;
      }
      if (
        latest.capacity !== current.capacity ||
        latest.active !== current.active ||
        (isSlot(latest) && slot && latest.reservedCount !== slot.reservedCount)
      ) {
        reviewUpdate(latest);
        return;
      }
      // Ambos endpoints aceptan capacidad y estado juntos y los persisten en su transacción.
      // Solo envía los campos editados para conservar otros cambios del servidor.
      const data = {
        ...(Number(capacity) !== current.capacity
          ? { capacity: Number(capacity) }
          : {}),
        ...(active !== current.active ? { active } : {}),
      };
      if (slot) await updateSlot(current.id, data);
      else await updateSlotTemplate(current.id, data);
      onSaved();
    } catch (cause) {
      setSaveError(
        cause instanceof Error
          ? cause.message
          : 'No se pudieron guardar los cambios.',
      );
      if (cause instanceof ApiError && cause.status === 409) {
        const updated = await refresh();
        if (updated) {
          reviewUpdate(updated);
        }
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <MotionConfig reducedMotion="user">
      <Modal
        variant="drawer"
        narrow
        title={slot ? 'Detalle de franja' : 'Configuración semanal'}
        description={
          slot
            ? longDate(slot.date)
            : weekdayLabel((current as SlotTemplate).weekday)
        }
        onClose={close}
      >
        <form onSubmit={submit} noValidate className="flex min-h-full flex-col">
          <div className="flex-1 space-y-6 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-xl font-semibold tabular-nums text-ink">
                {timeRange(current)}
              </h3>
              <span className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-600">
                {current.active ? 'Activa' : 'Inactiva'}
              </span>
            </div>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Sede</dt>
                <dd className="mt-1 font-medium">{facilityName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Tipo de tramo</dt>
                <dd className="mt-1">{contextLabel(current.context)}</dd>
              </div>
            </dl>
            {slot && (
              <div className="space-y-4 border-y border-slate-200 py-5">
                <dl className="grid grid-cols-3 gap-3 text-xs text-slate-500">
                  {[
                    ['Totales', slot.capacity],
                    ['Reservados', slot.reservedCount],
                    ['Disponibles', availableSeats(slot)],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
                <OccupancyBar slot={slot} />
                <span
                  className={`inline-block rounded-md border px-2 py-1 text-xs ${availabilityTone[availability(slot)]}`}
                >
                  {availabilityLabels[availability(slot)]}
                </span>
              </div>
            )}
            <div>
              <label
                className="block text-sm font-medium"
                htmlFor="schedule-capacity"
              >
                {slot ? 'Cupos de la franja' : 'Cupos por franja'}
              </label>
              <input
                id="schedule-capacity"
                autoFocus
                type="number"
                min={Math.max(1, slot?.reservedCount ?? 0)}
                step="1"
                inputMode="numeric"
                className={field}
                value={capacity}
                disabled={busy}
                aria-invalid={!!error}
                aria-describedby="schedule-capacity-help schedule-capacity-error"
                onChange={(e) => {
                  setCapacity(e.target.value);
                  setError(undefined);
                }}
              />
              <p
                id="schedule-capacity-error"
                role={error ? 'alert' : undefined}
                className="mt-1 text-xs text-rose-700"
              >
                {error}
              </p>
              <p
                id="schedule-capacity-help"
                className="mt-2 text-xs leading-relaxed text-slate-500"
              >
                {slot
                  ? `Hay ${slot.reservedCount} ${slot.reservedCount === 1 ? 'cupo reservado' : 'cupos reservados'}. La capacidad no puede reducirse por debajo de este valor.`
                  : 'Los cambios realizados en esta plantilla se aplican a futuras generaciones y no modifican las franjas existentes ni sus reservas.'}
              </p>
            </div>
            <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-slate-200 pt-5 text-sm font-medium">
              Franja habilitada
              <span className="relative inline-flex">
                <input
                  type="checkbox"
                  role="switch"
                  checked={active}
                  disabled={busy}
                  onChange={(e) => setActive(e.target.checked)}
                  className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                />
                <span
                  aria-hidden
                  className="inline-flex h-6 w-10 items-center rounded-full bg-slate-300 px-1 transition-colors peer-checked:bg-primary peer-checked:[&>span]:translate-x-4 peer-disabled:opacity-50 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary motion-reduce:transition-none"
                >
                  <span className="size-4 rounded-full bg-white shadow-xs transition-transform motion-reduce:transition-none" />
                </span>
              </span>
            </label>
            {saveError && (
              <p
                role="alert"
                className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800"
              >
                {saveError}
              </p>
            )}
          </div>
          <footer className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-200 bg-white p-5">
            <button
              type="button"
              className={btnSecondary}
              disabled={busy}
              onClick={close}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className={btnPrimary}
              disabled={busy || !dirty}
            >
              {busy ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </footer>
        </form>
      </Modal>
    </MotionConfig>
  );
}

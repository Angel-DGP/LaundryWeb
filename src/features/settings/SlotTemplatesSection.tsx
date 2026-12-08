import { useCallback, useState, type FormEvent } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../../shared/ui/Modal';
import {
  field,
  fieldInvalid as invalidField,
  btnPrimary as primary,
  btnSecondary as ghost,
} from '../../shared/ui/controls';
import {
  contextLabel,
  createSlotTemplate,
  describeGeneration,
  generateSlots,
  listSlotTemplates,
  TEMPLATE_HORIZON_DAYS,
  validateTemplateForm,
  WEEKDAYS,
  weekdayLabel,
  type SlotContext,
  type SlotTemplate,
  type TemplateForm,
} from '../../services/api/slotsApi';
import { ScheduleDrawer } from './schedule/ScheduleDrawer';
import { ScheduleEmpty, WeeklyTemplateGrid } from './schedule/ScheduleViews';
import {
  ScheduleError,
  ScheduleSkeleton,
  ScheduleSummary,
} from './schedule/SchedulePrimitives';
import { useScheduleQuery } from './schedule/useScheduleQuery';

const messageOf = (e: unknown) =>
  e instanceof Error
    ? e.message
    : 'No se pudo completar la operación. Intenta de nuevo.';
const order = (d: number) => (d === 0 ? 7 : d);
function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <span id={id} className="mt-1 block text-xs font-normal text-rose-700">
      {message}
    </span>
  ) : null;
}
type Failure = { weekday: number; message: string };

export function SlotTemplatesSection({
  facilityId,
  facilityName,
  context,
  onGenerated,
}: {
  facilityId: string;
  facilityName: string;
  context: SlotContext;
  onGenerated(): void;
}) {
  const { showToast } = useApp();
  const query = useCallback(
    () => listSlotTemplates(facilityId, context),
    [facilityId, context],
  );
  const {
    rows,
    loading,
    error: loadError,
    reload: load,
  } = useScheduleQuery(`${facilityId}|${context}`, query);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<TemplateForm | null>(null);
  const [initialForm, setInitialForm] = useState<TemplateForm | null>(null);
  const [formErrors, setFormErrors] = useState<
    ReturnType<typeof validateTemplateForm>
  >({});
  const [failures, setFailures] = useState<Failure[]>([]);
  const [selected, setSelected] = useState<SlotTemplate | null>(null);
  const openCreate = (
    weekday?: number,
    range?: { startTime: string; endTime: string },
  ) => {
    setFormErrors({});
    setFailures([]);
    const next: TemplateForm = {
      weekdays: weekday === undefined ? [] : [weekday],
      startTime: range?.startTime ?? '',
      endTime: range?.endTime ?? '',
      capacity: '',
    };
    setForm(next);
    setInitialForm(next);
  };
  const closeCreate = () => {
    if (busy) return;
    if (
      form &&
      !failures.length &&
      JSON.stringify(form) !== JSON.stringify(initialForm) &&
      !window.confirm('Tienes cambios sin guardar. ¿Quieres descartarlos?')
    )
      return;
    setForm(null);
  };
  const submitCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!form || busy) return;
    const errors = validateTemplateForm(form);
    setFormErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    const failed: Failure[] = [];
    let saved = 0;
    let created = 0;
    for (const weekday of [...form.weekdays].sort(
      (a, b) => order(a) - order(b),
    )) {
      try {
        const res = await createSlotTemplate({
          facilityId,
          context,
          weekday,
          startTime: form.startTime,
          endTime: form.endTime,
          capacity: Number(form.capacity),
        });
        saved++;
        created += res.generated?.created ?? 0;
      } catch (err) {
        failed.push({ weekday, message: messageOf(err) });
      }
    }
    setBusy(false);
    if (saved) {
      showToast({
        type: 'success',
        title:
          saved === 1
            ? 'Franja semanal guardada'
            : `${saved} franjas semanales guardadas`,
        message: `${created === 1 ? '1 franja creada' : `${created} franjas creadas`} en la agenda.`,
      });
      await load();
      if (created) onGenerated();
    }
    if (failed.length) setFailures(failed);
    else setForm(null);
  };
  const generateNow = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await generateSlots(facilityId);
      showToast({
        type: r.skippedReason ? 'error' : 'success',
        title: r.skippedReason
          ? 'No se gener? la agenda'
          : 'Generación de franjas completada',
        message: describeGeneration(r),
      });
      if (!r.skippedReason) {
        await load();
        onGenerated();
      }
    } catch (err) {
      showToast({
        type: 'error',
        title: 'No se pudo generar la agenda',
        message: messageOf(err),
      });
    } finally {
      setBusy(false);
    }
  };
  const activeRows = rows.filter((r) => r.active);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-ink">
            Plantilla semanal
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Define los horarios que el servidor utiliza para generar la agenda.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={ghost}
            disabled={busy || loading || activeRows.length === 0}
            onClick={() => void generateNow()}
          >
            <RefreshCw
              className={`size-4 ${busy ? 'motion-safe:animate-spin' : ''}`}
              aria-hidden
            />
            {busy ? 'Procesando...' : 'Generar ahora'}
          </button>
          <button
            type="button"
            className={primary}
            disabled={busy}
            onClick={() => openCreate()}
          >
            <Plus size={16} aria-hidden />
            Nueva franja semanal
          </button>
        </div>
      </div>
      {loading ? (
        <ScheduleSkeleton />
      ) : loadError ? (
        <ScheduleError
          title="No se pudo cargar la plantilla semanal."
          message={loadError}
          retry={() => void load()}
        />
      ) : (
        <>
          <ScheduleSummary
            items={[
              {
                label: 'Días configurados',
                value: `${new Set(rows.map((r) => r.weekday)).size} de 7`,
              },
              { label: 'Franjas activas', value: activeRows.length },
              {
                label: 'Cupos semanales',
                value: activeRows.reduce((n, r) => n + r.capacity, 0),
              },
            ]}
            scope="Configuración recurrente · Capacidad semanal activa, independiente de las reservas de la agenda."
          />
          {rows.length ? (
            <WeeklyTemplateGrid
              rows={rows}
              selectedId={selected?.id}
              onSelect={setSelected}
              onCreate={openCreate}
            />
          ) : (
            <ScheduleEmpty template onCreate={() => openCreate()} />
          )}
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-sm border border-sky-200 bg-sky-50"
                aria-hidden
              />
              Activa
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-sm border border-slate-200 bg-slate-100"
                aria-hidden
              />
              Inactiva
            </span>
            <span>— Sin configuración</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-500">
            Generación automática de los próximos {TEMPLATE_HORIZON_DAYS} días,
            con revisión cada hora. Los cambios no modifican las franjas
            existentes ni sus reservas.
          </p>
        </>
      )}
      {selected && (
        <ScheduleDrawer
          key={selected.id}
          record={selected}
          facilityName={facilityName}
          onClose={() => setSelected(null)}
          refresh={async () =>
            (await load())?.find((r) => r.id === selected.id)
          }
          onSaved={() => {
            setSelected(null);
            showToast({
              type: 'success',
              title: 'Plantilla semanal actualizada',
              message:
                'Los cambios aplican a futuras generaciones. Las franjas existentes se mantienen.',
            });
            void load();
            onGenerated();
          }}
        />
      )}
      {form && (
        <Modal
          title="Nueva franja semanal"
          description={`${contextLabel(context)} · ${facilityName}. Se crea una franja semanal por cada día elegido.`}
          onClose={closeCreate}
        >
          <form
            className="space-y-4 p-5 sm:p-6"
            onSubmit={submitCreate}
            noValidate
          >
            <fieldset disabled={busy} className="contents">
              <fieldset aria-describedby="template-days-error">
                <legend className="text-sm font-medium">
                  Días de la semana
                </legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {WEEKDAYS.map((d) => {
                    const on = form.weekdays.includes(d.value);
                    return (
                      <label
                        key={d.value}
                        className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                          on
                            ? 'border-sky-700 bg-sky-50 font-semibold text-sky-900'
                            : 'border-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() =>
                            setForm({
                              ...form,
                              weekdays: on
                                ? form.weekdays.filter((x) => x !== d.value)
                                : [...form.weekdays, d.value],
                            })
                          }
                        />
                        {d.label}
                      </label>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className={`${ghost} mt-2`}
                  onClick={() =>
                    setForm({ ...form, weekdays: [1, 2, 3, 4, 5] })
                  }
                >
                  Lunes a viernes
                </button>
                <FieldError
                  id="template-days-error"
                  message={formErrors.weekdays}
                />
              </fieldset>
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-sm font-medium">
                    Hora de inicio
                    <input
                      type="time"
                      aria-invalid={!!formErrors.startTime}
                      aria-describedby="template-start-error"
                      className={`${field} ${formErrors.startTime ? invalidField : ''}`}
                      value={form.startTime}
                      onChange={(e) =>
                        setForm({ ...form, startTime: e.target.value })
                      }
                    />
                  </label>
                  <FieldError
                    id="template-start-error"
                    message={formErrors.startTime}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium">
                    Hora de fin
                    <input
                      type="time"
                      aria-invalid={!!formErrors.endTime}
                      aria-describedby="template-end-error"
                      className={`${field} ${formErrors.endTime ? invalidField : ''}`}
                      value={form.endTime}
                      onChange={(e) =>
                        setForm({ ...form, endTime: e.target.value })
                      }
                    />
                  </label>
                  <FieldError
                    id="template-end-error"
                    message={formErrors.endTime}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium">
                    Cupos por franja
                    <input
                      inputMode="numeric"
                      aria-invalid={!!formErrors.capacity}
                      aria-describedby="template-capacity-error"
                      className={`${field} ${formErrors.capacity ? invalidField : ''}`}
                      value={form.capacity}
                      onChange={(e) =>
                        setForm({ ...form, capacity: e.target.value })
                      }
                      placeholder="Ej: 10"
                    />
                  </label>
                  <FieldError
                    id="template-capacity-error"
                    message={formErrors.capacity}
                  />
                </div>
              </div>
              {failures.length > 0 && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900"
                >
                  <p className="font-semibold">
                    {failures.length === 1
                      ? 'Un día no se guardó:'
                      : `${failures.length} días no se guardaron:`}
                  </p>
                  <ul className="mt-2 list-disc space-y-1 pl-4">
                    {failures.map((f) => (
                      <li key={f.weekday}>
                        {weekdayLabel(f.weekday)}: {f.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button type="button" className={ghost} onClick={closeCreate}>
                  {failures.length ? 'Cerrar' : 'Cancelar'}
                </button>
                <button type="submit" className={primary} disabled={busy}>
                  {busy ? 'Guardando...' : 'Guardar franja semanal'}
                </button>
              </div>
            </fieldset>
          </form>
        </Modal>
      )}
    </div>
  );
}

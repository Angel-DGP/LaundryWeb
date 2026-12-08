import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, Plus } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../../shared/ui/Modal';
import {
  field,
  fieldInvalid as invalidField,
  btnPrimary as primary,
  btnSecondary as ghost,
  focusRing,
} from '../../shared/ui/controls';
import { getFacilities } from '../../services/api/geoApi';
import { SlotTemplatesSection } from './SlotTemplatesSection';
import {
  addDays,
  createSlot,
  datesBetween,
  formatSlotDate,
  listSlots,
  SLOT_CONTEXTS,
  todayInAgenda,
  validateSlotForm,
  type Slot,
  type SlotContext,
  type SlotForm,
} from '../../services/api/slotsApi';
import {
  availability,
  shortDate,
  startOfWeek,
  summarizeSlots,
  weekDates,
  type Availability,
} from './schedule/scheduleModel';
import { useScheduleQuery } from './schedule/useScheduleQuery';
import {
  ScheduleError,
  ScheduleLegend,
  ScheduleRules,
  ScheduleSkeleton,
  ScheduleSummary,
} from './schedule/SchedulePrimitives';
import {
  ScheduleCalendar,
  ScheduleEmpty,
  ScheduleList,
} from './schedule/ScheduleViews';
import { ScheduleToolbar } from './schedule/ScheduleToolbar';
import { ScheduleDrawer } from './schedule/ScheduleDrawer';

const messageOf = (e: unknown) =>
  e instanceof Error
    ? e.message
    : 'No se pudo completar la operación. Intenta de nuevo.';
function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <span id={id} className="mt-1 block text-xs font-normal text-rose-700">
      {message}
    </span>
  ) : null;
}
type Site = { id: string; name: string };
type Failure = { date: string; message: string };

export function TimeSlotsPanel() {
  const { showToast } = useApp();
  const today = todayInAgenda();
  const [sites, setSites] = useState<Site[]>([]);
  const [sitesError, setSitesError] = useState('');
  const [sitesLoading, setSitesLoading] = useState(true);
  const [tab, setTab] = useState<'agenda' | 'template'>('agenda');
  const [view, setView] = useState<'calendar' | 'list'>('calendar');
  const [status, setStatus] = useState<Availability | 'all'>('all');
  const [filters, setFilters] = useState({
    facilityId: '',
    context: 'DRIVER_PICKUP' as SlotContext,
    from: startOfWeek(today),
    to: addDays(startOfWeek(today), 6),
  });
  const [week, setWeek] = useState(startOfWeek(today));
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<SlotForm | null>(null);
  const [initialForm, setInitialForm] = useState<SlotForm | null>(null);
  const [formErrors, setFormErrors] = useState<
    ReturnType<typeof validateSlotForm>
  >({});
  const [failures, setFailures] = useState<Failure[]>([]);
  const [selected, setSelected] = useState<Slot | null>(null);
  const [initialActive, setInitialActive] = useState<boolean>();
  const selectSlot = (slot: Slot, intent?: 'toggle') => {
    setInitialActive(intent === 'toggle' ? !slot.active : undefined);
    setSelected(slot);
  };
  const query = useCallback(
    () => (filters.facilityId ? listSlots(filters) : Promise.resolve([])),
    [filters],
  );
  const queryKey = `${filters.facilityId}|${filters.context}|${filters.from}|${filters.to}`;
  const {
    rows: slots,
    loading,
    error: loadError,
    reload: loadSlots,
  } = useScheduleQuery(queryKey, query);
  const loadSites = useCallback(async () => {
    setSitesLoading(true);
    setSitesError('');
    try {
      const rows = (await getFacilities()).filter((f) => f.active !== false);
      setSites(rows.map((f) => ({ id: f.id, name: f.name })));
      setFilters((prev) =>
        rows.some((f) => f.id === prev.facilityId)
          ? prev
          : { ...prev, facilityId: rows[0]?.id ?? '' },
      );
    } catch (e) {
      setSitesError(messageOf(e));
    } finally {
      setSitesLoading(false);
    }
  }, []);
  useEffect(() => {
    void loadSites();
  }, [loadSites]);
  const siteName = (id: string) => sites.find((s) => s.id === id)?.name ?? '';
  const openCreate = () => {
    setFormErrors({});
    setFailures([]);
    const next: SlotForm = {
      facilityId: filters.facilityId,
      context: filters.context,
      date: filters.from >= today ? filters.from : today,
      until: '',
      startTime: '',
      endTime: '',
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
    const errors = validateSlotForm(form, today);
    setFormErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    const failed: Failure[] = [];
    let created = 0;
    for (const date of datesBetween(form.date, form.until || undefined)) {
      try {
        await createSlot({
          facilityId: form.facilityId,
          context: form.context,
          date,
          startTime: form.startTime,
          endTime: form.endTime,
          capacity: Number(form.capacity),
        });
        created++;
      } catch (err) {
        failed.push({ date, message: messageOf(err) });
      }
    }
    setBusy(false);
    if (created) {
      showToast({
        type: 'success',
        title: created === 1 ? 'Franja creada' : `${created} franjas creadas`,
      });
      // Sitúa al administrador en el período creado cuando estaba fuera del rango consultado.
      if (
        form.facilityId !== filters.facilityId ||
        form.context !== filters.context ||
        form.date < filters.from ||
        form.date > filters.to
      ) {
        const nextWeek = startOfWeek(form.date);
        setWeek(nextWeek);
        setFilters({
          facilityId: form.facilityId,
          context: form.context,
          from: nextWeek,
          to: addDays(nextWeek, 6),
        });
      } else void loadSlots();
    }
    if (failed.length) setFailures(failed);
    else setForm(null);
  };
  const navigateWeek = (date: string) => {
    const nextWeek = startOfWeek(date);
    setWeek(nextWeek);
    setFilters((prev) => ({
      ...prev,
      from: nextWeek,
      to: addDays(nextWeek, 6),
    }));
  };
  const filtered = slots.filter(
    (s) => status === 'all' || availability(s) === status,
  );
  const days = weekDates(week);
  const visible = filtered.filter((s) => days.includes(s.date));
  const totals = summarizeSlots(filtered);
  const repeatCount = form
    ? datesBetween(form.date, form.until || undefined).length
    : 0;
  const sharedContext = `${filters.facilityId}|${filters.context}`;

  return (
    <MotionConfig reducedMotion="user">
      <section
        className="fintech-card min-w-0 overflow-hidden"
        aria-label="Franjas horarias y cupos"
      >
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 p-5">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-ink">
              <CalendarDays className="size-5 text-primary" aria-hidden />
              Franjas horarias y cupos
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Administra los horarios y la capacidad de recogidas y entregas.
            </p>
          </div>
          {tab === 'agenda' && (
            <button
              type="button"
              className={primary}
              onClick={openCreate}
              disabled={!sites.length || sitesLoading}
            >
              <Plus size={16} aria-hidden />
              Nueva franja
            </button>
          )}
        </header>
        <div className="space-y-5 p-4 sm:p-5">
          {sitesLoading ? (
            <ScheduleSkeleton />
          ) : sitesError ? (
            <ScheduleError
              title="No se pudieron cargar las sedes."
              message={sitesError}
              retry={() => void loadSites()}
            />
          ) : !sites.length ? (
            <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
              No hay sedes activas. Crea una sede en Sedes para poder configurar
              sus franjas.
            </p>
          ) : (
            <>
              <div className="grid max-w-3xl gap-3 sm:grid-cols-2">
                <label className="text-xs font-medium text-slate-600">
                  Sede
                  <select
                    className={field}
                    value={filters.facilityId}
                    onChange={(e) => {
                      setSelected(null);
                      setFilters({ ...filters, facilityId: e.target.value });
                    }}
                  >
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Tipo de tramo
                  <select
                    className={field}
                    value={filters.context}
                    onChange={(e) => {
                      setSelected(null);
                      setFilters({
                        ...filters,
                        context: e.target.value as SlotContext,
                      });
                    }}
                  >
                    {SLOT_CONTEXTS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div
                role="tablist"
                aria-label="Configuración de horarios"
                className="flex gap-5 border-b border-slate-200"
                onKeyDown={(e) => {
                  if (
                    ['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)
                  ) {
                    e.preventDefault();
                    const next =
                      e.key === 'Home'
                        ? 'agenda'
                        : e.key === 'End'
                          ? 'template'
                          : tab === 'agenda'
                            ? 'template'
                            : 'agenda';
                    setTab(next);
                    document.getElementById(`schedule-tab-${next}`)?.focus();
                  }
                }}
              >
                {(['agenda', 'template'] as const).map((key) => (
                  <button
                    type="button"
                    role="tab"
                    id={`schedule-tab-${key}`}
                    aria-controls={`schedule-panel-${key}`}
                    aria-selected={tab === key}
                    tabIndex={tab === key ? 0 : -1}
                    key={key}
                    onClick={() => setTab(key)}
                    className={`border-b-2 px-1 pb-3 text-sm font-medium ${tab === key ? 'border-primary text-primary' : 'border-transparent text-slate-500 hover:text-ink'} ${focusRing}`}
                  >
                    {key === 'agenda'
                      ? 'Agenda y disponibilidad'
                      : 'Plantilla semanal'}
                  </button>
                ))}
              </div>
              {tab === 'agenda' ? (
                <div
                  role="tabpanel"
                  id="schedule-panel-agenda"
                  aria-labelledby="schedule-tab-agenda"
                  className="space-y-5"
                >
                  <ScheduleToolbar
                    from={filters.from}
                    to={filters.to}
                    week={week}
                    today={today}
                    view={view}
                    status={status}
                    onWeek={navigateWeek}
                    onRange={(from, to) => {
                      setFilters({ ...filters, from, to });
                      setWeek(startOfWeek(from));
                    }}
                    onView={setView}
                    onStatus={setStatus}
                  />
                  {loading ? (
                    <ScheduleSkeleton />
                  ) : loadError ? (
                    <ScheduleError
                      title="No se pudieron cargar las franjas."
                      message={loadError}
                      retry={() => void loadSlots()}
                    />
                  ) : (
                    <>
                      <ScheduleSummary
                        items={[
                          { label: 'Franjas', value: totals.count },
                          { label: 'Cupos activos', value: totals.capacity },
                          { label: 'Reservados', value: totals.reserved },
                          { label: 'Disponibles', value: totals.available },
                        ]}
                        scope={`Del ${shortDate(filters.from)} al ${shortDate(filters.to)} · ${status === 'all' ? 'Todos los estados' : 'Estado filtrado'} · Cupos y reservas de franjas activas.`}
                      />
                      {filtered.length === 0 ? (
                        <>
                          <ScheduleEmpty onCreate={openCreate} />
                          {status !== 'all' && (
                            <button
                              type="button"
                              className={ghost}
                              onClick={() => setStatus('all')}
                            >
                              Mostrar todos los estados
                            </button>
                          )}
                        </>
                      ) : view === 'calendar' ? (
                        <>
                          <ScheduleCalendar
                            slots={visible}
                            days={days}
                            today={today}
                            selectedId={selected?.id}
                            onSelect={selectSlot}
                          />
                          {visible.length === 0 && (
                            <p className="text-sm text-slate-500">
                              No hay franjas en la semana visible. Consulta la
                              lista para ver el rango completo.
                            </p>
                          )}
                        </>
                      ) : (
                        <ScheduleList
                          slots={filtered}
                          resetKey={`${queryKey}|${status}`}
                          onSelect={selectSlot}
                        />
                      )}
                      <ScheduleLegend />
                    </>
                  )}
                </div>
              ) : (
                <div
                  role="tabpanel"
                  id="schedule-panel-template"
                  aria-labelledby="schedule-tab-template"
                >
                  <SlotTemplatesSection
                    key={sharedContext}
                    facilityId={filters.facilityId}
                    facilityName={siteName(filters.facilityId)}
                    context={filters.context}
                    onGenerated={() => void loadSlots()}
                  />
                </div>
              )}
            </>
          )}
        </div>
        <ScheduleRules />
        {selected && (
          <ScheduleDrawer
            key={selected.id}
            record={selected}
            initialActive={initialActive}
            facilityName={siteName(selected.facilityId)}
            onClose={() => setSelected(null)}
            refresh={async () =>
              (await loadSlots())?.find((s) => s.id === selected.id)
            }
            onSaved={() => {
              setSelected(null);
              showToast({
                type: 'success',
                title: 'Franja actualizada correctamente',
              });
              void loadSlots();
            }}
          />
        )}
        {form && (
          <Modal
            title="Nueva franja"
            description="Si eliges una fecha final, se crea la misma franja para cada día del rango."
            onClose={closeCreate}
          >
            <form
              className="space-y-4 p-5 sm:p-6"
              onSubmit={submitCreate}
              noValidate
            >
              <fieldset disabled={busy} className="contents">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-sm font-medium">
                      Sede
                      <select
                        aria-describedby="slot-site-error"
                        className={`${field} ${formErrors.facilityId ? invalidField : ''}`}
                        value={form.facilityId}
                        onChange={(e) =>
                          setForm({ ...form, facilityId: e.target.value })
                        }
                      >
                        {sites.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <FieldError
                      id="slot-site-error"
                      message={formErrors.facilityId}
                    />
                  </div>
                  <label className="block text-sm font-medium">
                    Tipo de tramo
                    <select
                      className={field}
                      value={form.context}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          context: e.target.value as SlotContext,
                        })
                      }
                    >
                      {SLOT_CONTEXTS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div>
                    <label className="block text-sm font-medium">
                      Fecha
                      <input
                        type="date"
                        min={today}
                        aria-invalid={!!formErrors.date}
                        aria-describedby="slot-date-error"
                        className={`${field} ${formErrors.date ? invalidField : ''}`}
                        value={form.date}
                        onChange={(e) =>
                          setForm({ ...form, date: e.target.value })
                        }
                      />
                    </label>
                    <FieldError
                      id="slot-date-error"
                      message={formErrors.date}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium">
                      Repetir hasta (opcional)
                      <input
                        type="date"
                        min={form.date || today}
                        aria-invalid={!!formErrors.until}
                        aria-describedby="slot-until-error"
                        className={`${field} ${formErrors.until ? invalidField : ''}`}
                        value={form.until}
                        onChange={(e) =>
                          setForm({ ...form, until: e.target.value })
                        }
                      />
                    </label>
                    <FieldError
                      id="slot-until-error"
                      message={formErrors.until}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium">
                      Hora de inicio
                      <input
                        type="time"
                        aria-invalid={!!formErrors.startTime}
                        aria-describedby="slot-start-error"
                        className={`${field} ${formErrors.startTime ? invalidField : ''}`}
                        value={form.startTime}
                        onChange={(e) =>
                          setForm({ ...form, startTime: e.target.value })
                        }
                      />
                    </label>
                    <FieldError
                      id="slot-start-error"
                      message={formErrors.startTime}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium">
                      Hora de fin
                      <input
                        type="time"
                        aria-invalid={!!formErrors.endTime}
                        aria-describedby="slot-end-error"
                        className={`${field} ${formErrors.endTime ? invalidField : ''}`}
                        value={form.endTime}
                        onChange={(e) =>
                          setForm({ ...form, endTime: e.target.value })
                        }
                      />
                    </label>
                    <FieldError
                      id="slot-end-error"
                      message={formErrors.endTime}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium">
                      Cupos por franja
                      <input
                        inputMode="numeric"
                        aria-invalid={!!formErrors.capacity}
                        aria-describedby="slot-capacity-error"
                        className={`${field} ${formErrors.capacity ? invalidField : ''}`}
                        value={form.capacity}
                        onChange={(e) =>
                          setForm({ ...form, capacity: e.target.value })
                        }
                        placeholder="Ej: 10"
                      />
                    </label>
                    <FieldError
                      id="slot-capacity-error"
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
                        ? 'Una franja no se creó:'
                        : `${failures.length} franjas no se crearon:`}
                    </p>
                    <ul className="mt-2 list-disc space-y-1 pl-4">
                      {failures.map((f) => (
                        <li key={f.date}>
                          {formatSlotDate(f.date)}: {f.message}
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
                    {busy
                      ? 'Creando...'
                      : repeatCount > 1
                        ? `Crear ${repeatCount} franjas`
                        : 'Crear franja'}
                  </button>
                </div>
              </fieldset>
            </form>
          </Modal>
        )}
      </section>
    </MotionConfig>
  );
}

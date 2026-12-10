import { useState } from 'react';
import {
  CalendarClock,
  Check,
  Globe,
  History,
  Receipt,
  ShieldCheck,
  Truck,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import {
  btnPrimary,
  btnSecondary,
  field,
  focusRing,
} from '../../shared/ui/controls';
import { REQUIRED_FOR_ORDERS } from '../../services/api/policyApi';
import {
  ALL_FIELDS,
  CATEGORIES,
  fieldCategory,
  policyDate,
  type CategoryId,
  type Parameter,
  type SettingsCategory,
} from './policy/settingsModel';
import { usePolicyDraft } from './policy/usePolicyDraft';
import { useSettingsExitGuard } from './policy/useSettingsExitGuard';
import { PolicyCategoryFields, updateDraft } from './policy/PolicyFields';
import {
  PolicyHistory,
  SettingsError,
  SettingsSkeleton,
} from './policy/PolicyHistory';
import {
  DiscardPolicyDialog,
  LeavePolicyDialog,
  PublishPolicyDialog,
} from './policy/PolicyDialogs';

const ICONS: Record<CategoryId, LucideIcon> = {
  general: Globe,
  pricing: Receipt,
  cancellations: CalendarClock,
  logistics: Truck,
  wallet: Wallet,
  verification: ShieldCheck,
};
export function PolicyPanel() {
  const model = usePolicyDraft();
  const [category, setCategory] = useState<SettingsCategory>('general');
  const [reviewing, setReviewing] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const dirty = model.changes.length > 0;
  const guard = useSettingsExitGuard(dirty, model.busy);
  const selected = CATEGORIES.find((c) => c.id === category);
  const changed = new Set(model.changes.map((c) => c.field.key));
  const visibleActive = model.conflict ?? model.active;
  const missing = REQUIRED_FOR_ORDERS.filter(
    ({ key }) =>
      model.active?.[key] === null || model.active?.[key] === undefined,
  );
  const counts = (id: CategoryId) =>
    model.changes.filter((c) => c.field.category === id).length;
  const hasErrors = (id: CategoryId) =>
    ALL_FIELDS.some((f) => f.category === id && model.errors[f.key]);
  const locateError = (errors: ReturnType<typeof model.validate>) => {
    const first = ALL_FIELDS.find((f) => errors[f.key]);
    if (!first) return;
    setCategory(fieldCategory(first.key));
    window.requestAnimationFrame(() =>
      document.getElementById(`policy-${first.key}`)?.focus(),
    );
  };
  const review = () => {
    const errors = model.validate(false);
    if (Object.keys(errors).length) locateError(errors);
    else setReviewing(true);
  };
  const onChange = (key: Parameter, value: string | boolean | null) => {
    model.setDraft((prev) => updateDraft(prev, key, value));
    model.setErrors((prev) => ({ ...prev, [key]: undefined }));
  };
  return (
    <section
      aria-label="Políticas globales del sistema"
      className="min-w-0 rounded-xl border border-slate-200 bg-white"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6">
        <div>
          <h2 className="text-base font-semibold text-ink">
            Políticas globales
          </h2>
          {visibleActive ? (
            <>
              <p className="mt-1 text-xs text-slate-500">
                Última publicación:{' '}
                {policyDate(visibleActive.createdAt, visibleActive.timezone)}
              </p>
              {visibleActive.reason && (
                <p className="mt-1 max-w-3xl break-words text-sm text-slate-600">
                  {visibleActive.reason}
                </p>
              )}
            </>
          ) : (
            !model.loading &&
            !model.loadError && (
              <p className="mt-1 text-sm text-slate-500">
                Todavía no hay una política publicada. Completa los parámetros y
                revisa la primera configuración.
              </p>
            )
          )}
        </div>
        {visibleActive && (
          <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">
            Versión {visibleActive.version} vigente
          </span>
        )}
      </header>
      <div className="min-w-0 md:grid md:grid-cols-[224px_minmax(0,1fr)]">
        <nav
          aria-label="Categorías de configuración"
          className="border-b border-slate-200 p-3 md:border-r md:border-b-0 md:p-4"
        >
          <label className="block text-xs font-medium text-slate-600 md:hidden">
            Categoría de configuración
            <select
              className={field}
              value={category}
              disabled={model.busy}
              onChange={(e) => setCategory(e.target.value as SettingsCategory)}
            >
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                  {counts(c.id) ? ` (${counts(c.id)} cambios)` : ''}
                  {hasErrors(c.id) ? ' · Con errores' : ''}
                </option>
              ))}
              <option value="history">Historial de versiones</option>
            </select>
          </label>
          <div className="hidden space-y-1 md:block">
            {CATEGORIES.map((c) => {
              const Icon = ICONS[c.id],
                count = counts(c.id),
                errors = hasErrors(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-current={category === c.id ? 'page' : undefined}
                  disabled={model.busy}
                  onClick={() => setCategory(c.id)}
                  className={`flex w-full items-start gap-2.5 rounded-lg px-3 py-3 text-left text-[13px] leading-5 transition-colors ${category === c.id ? 'bg-primary-soft font-semibold text-primary' : 'text-slate-600 hover:bg-slate-50'} disabled:opacity-50 ${focusRing}`}
                >
                  <Icon size={17} className="mt-0.5 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1">
                    {c.label}
                    {errors && (
                      <span className="block text-xs font-normal text-rose-700">
                        Con errores
                      </span>
                    )}
                  </span>
                  {count > 0 && (
                    <span
                      aria-label={`${count} cambios pendientes`}
                      className="rounded bg-white px-1.5 text-xs tabular-nums text-primary"
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
            <div className="mt-3 border-t border-slate-200 pt-3">
              <button
                type="button"
                aria-current={category === 'history' ? 'page' : undefined}
                disabled={model.busy}
                onClick={() => setCategory('history')}
                className={`flex w-full items-start gap-2.5 rounded-lg px-3 py-3 text-left text-[13px] leading-5 ${category === 'history' ? 'bg-primary-soft font-semibold text-primary' : 'text-slate-600 hover:bg-slate-50'} ${focusRing}`}
              >
                <History size={17} className="mt-0.5 shrink-0" aria-hidden />
                Historial de versiones
              </button>
            </div>
          </div>
        </nav>
        <div className="min-w-0 p-5 sm:p-6">
          {model.loading ? (
            <SettingsSkeleton />
          ) : model.loadError ? (
            <SettingsError
              title="No se pudo cargar la configuración."
              error={model.loadError}
              retry={() => void model.load()}
            />
          ) : (
            <>
              <div className="mb-6">
                <h3
                  id="policy-category-title"
                  tabIndex={-1}
                  className="text-xl font-semibold tracking-tight text-ink"
                >
                  {selected?.label ?? 'Historial de versiones'}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-500">
                  {selected?.description ??
                    'Consulta el registro de las políticas globales publicadas en el sistema.'}
                </p>
              </div>
              {model.conflict && (
                <div
                  role="alert"
                  className="mb-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
                >
                  <p>
                    Hay una versión más reciente en el servidor. Tu borrador se
                    basa en la versión {model.active?.version ?? 'inicial'} y se
                    conserva sin publicar.
                  </p>
                  <button
                    type="button"
                    className={`${btnSecondary} mt-3`}
                    onClick={() => setDiscarding(true)}
                  >
                    Cargar versión vigente
                  </button>
                </div>
              )}
              {model.active && missing.length > 0 && category !== 'history' && (
                <p
                  role="alert"
                  className="mb-5 rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-900"
                >
                  Falta configurar: {missing.map((m) => m.label).join(', ')}.
                  Sin estos valores el servidor no puede calcular el precio de
                  una solicitud.
                </p>
              )}
              {category === 'history' ? (
                <PolicyHistory
                  rows={model.history}
                  loading={model.historyLoading}
                  error={model.historyError}
                  retry={() => void model.loadHistory()}
                />
              ) : (
                <fieldset
                  disabled={model.busy}
                  aria-labelledby="policy-category-title"
                  className="min-w-0 max-w-3xl"
                >
                  <PolicyCategoryFields
                    category={category}
                    form={model.draft}
                    errors={model.errors}
                    changed={changed}
                    onChange={onChange}
                  />
                </fieldset>
              )}
            </>
          )}
        </div>
      </div>
      {!model.loading &&
        !model.loadError &&
        (category !== 'history' || dirty) && (
          <footer
            className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-3 rounded-b-xl border-t border-slate-200 bg-white px-5 py-4 sm:px-6"
            aria-label="Acciones de configuración"
          >
            <div aria-live="polite" className="text-sm text-ink">
              {dirty ? (
                <>
                  <p className="font-medium">
                    {model.changes.length}{' '}
                    {model.changes.length === 1
                      ? 'cambio pendiente'
                      : 'cambios pendientes'}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {Object.values(model.errors).some(Boolean)
                      ? 'Revisa los campos con errores antes de continuar.'
                      : 'Aún no publicados'}
                  </p>
                </>
              ) : (
                <p className="inline-flex items-center gap-2 text-slate-500">
                  <Check size={16} aria-hidden />
                  Sin cambios pendientes
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={btnSecondary}
                disabled={!dirty || model.busy}
                onClick={() => setDiscarding(true)}
              >
                Descartar
              </button>
              <button
                type="button"
                className={btnPrimary}
                disabled={!dirty || model.busy}
                onClick={review}
              >
                Revisar cambios
              </button>
            </div>
          </footer>
        )}
      {reviewing && (
        <PublishPolicyDialog
          version={model.active?.version}
          changes={model.changes}
          reason={model.draft.reason}
          reasonError={model.errors.reason}
          error={model.publishError}
          busy={model.busy}
          conflict={!!model.conflict}
          onReason={(reason) => {
            model.setDraft((prev) => ({ ...prev, reason }));
            model.setErrors((prev) => ({ ...prev, reason: undefined }));
          }}
          close={() => setReviewing(false)}
          publish={() => {
            void model.publish().then((success) => {
              if (success) {
                setReviewing(false);
                window.requestAnimationFrame(() => document.getElementById('policy-category-title')?.focus());
              }
            });
          }}
          loadLatest={() => { setReviewing(false); setDiscarding(true); }}
        />
      )}
      {discarding && (
        <DiscardPolicyDialog
          count={model.changes.length}
          latest={!!model.conflict}
          close={() => setDiscarding(false)}
          confirm={() => {
            model.discard();
            setDiscarding(false);
            setReviewing(false);
            window.requestAnimationFrame(() => document.getElementById('policy-category-title')?.focus());
          }}
        />
      )}
      {guard.pending && (
        <LeavePolicyDialog stay={guard.stay} leave={guard.leave} />
      )}
    </section>
  );
}

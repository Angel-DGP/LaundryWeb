import { Fragment, useId } from 'react';
import {
  field as inputStyle,
  fieldInvalid,
  focusRing,
} from '../../../shared/ui/controls';
import {
  type FlagField,
  type NumberField,
  type PolicyForm,
} from '../../../services/api/policyApi';
import {
  CATEGORIES,
  durationLabel,
  loyaltyExample,
  type CategoryId,
  type FieldSpec,
  type Parameter,
} from './settingsModel';

type Errors = Partial<Record<keyof PolicyForm, string>>;
export function PolicyCategoryFields({
  category,
  form,
  errors,
  changed,
  onChange,
}: {
  category: CategoryId;
  form: PolicyForm;
  errors: Errors;
  changed: Set<Parameter>;
  onChange(key: Parameter, value: string | boolean | null): void;
}) {
  const definition = CATEGORIES.find((c) => c.id === category)!;
  return (
    <div className="space-y-7">
      {definition.groups.map((group) => (
        <section
          key={group.title}
          className="border-b border-slate-100 pb-7 last:border-0 last:pb-0"
          aria-label={group.title}
        >
          <h4 className="text-base font-medium text-ink">{group.title}</h4>
          {group.description && (
            <p className="mt-1 text-sm text-slate-500">{group.description}</p>
          )}
          <div
            className={`mt-4 ${group.rows ? 'divide-y divide-slate-100' : 'grid gap-x-6 gap-y-5 sm:grid-cols-2'}`}
          >
            {group.fields
              .filter((spec) => !spec.hidden)
              .map((spec) => (
                <Fragment key={spec.key}>
                  <PolicyField
                    spec={spec}
                    value={form[spec.key]}
                    error={errors[spec.key]}
                    changed={changed.has(spec.key)}
                    row={group.rows}
                    dependent={
                      spec.key === 'driverLimit'
                        ? { active: form.enforceDriverLimit }
                        : undefined
                    }
                    onChange={(value) => onChange(spec.key, value)}
                    extra={
                      spec.key === 'driverLimit'
                        ? form.enforceDriverLimit
                          ? 'El límite se exigirá al publicar esta configuración.'
                          : 'El límite no se está aplicando. Puedes dejar su valor preparado sin activar la política.'
                        : undefined
                    }
                  />
                  {spec.key === 'pointsCurrencyAmount' && (
                    <LoyaltyExample rate={form.pointsPerCurrencyUnit} amount={form.pointsCurrencyAmount} />
                  )}
                </Fragment>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}
function PolicyField({
  spec,
  value,
  error,
  changed,
  row,
  dependent,
  onChange,
  extra,
}: {
  spec: FieldSpec;
  value: string | boolean | null;
  error?: string;
  changed: boolean;
  row?: boolean;
  // Campo que depende de un interruptor: se agrupa en un bloque y se atenúa si la política está apagada.
  dependent?: { active: boolean };
  onChange(value: string | boolean | null): void;
  extra?: string;
}) {
  const descriptionId = useId();
  const id = `policy-${spec.key}`;
  const marker = changed && (
    <span className="ml-2 text-xs font-normal text-primary">Modificado</span>
  );
  if (spec.kind === 'toggle')
    return (
      <div className="sm:col-span-2">
        <label
          className="flex cursor-pointer items-start justify-between gap-5"
          htmlFor={id}
        >
          <span className="min-w-0">
            <span className="text-sm font-medium text-ink">
              {spec.label}
              {marker}
            </span>
            <span
              id={descriptionId}
              className="mt-1 block max-w-lg text-xs leading-relaxed text-slate-500"
            >
              {spec.description}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2 pt-0.5">
            <span className="text-xs text-slate-500">
              {value === null
                ? 'Sin configurar'
                : value
                  ? 'Activado'
                  : 'Desactivado'}
            </span>
            <span className="relative inline-flex">
              <input
                id={id}
                role="switch"
                type="checkbox"
                checked={value === true}
                aria-label={spec.label}
                aria-describedby={descriptionId}
                onChange={(e) => onChange(e.target.checked)}
                className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
              />
              <span
                aria-hidden
                className="inline-flex h-6 w-10 items-center rounded-full bg-slate-300 px-1 transition-colors peer-checked:bg-primary peer-checked:[&>span]:translate-x-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary motion-reduce:transition-none"
              >
                <span className="size-4 rounded-full bg-white shadow-xs transition-transform motion-reduce:transition-none" />
              </span>
            </span>
          </span>
        </label>
        {spec.key === 'taxIncluded' && value !== null && (
          <button
            type="button"
            className={`mt-2 rounded text-xs text-slate-500 underline decoration-slate-300 underline-offset-2 hover:text-primary ${focusRing}`}
            onClick={() => onChange(null)}
          >
            Dejar IVA incluido sin configurar
          </button>
        )}
      </div>
    );
  const string = typeof value === 'string' ? value : '';
  const equivalence = spec.kind === 'minutes' ? durationLabel(string) : '';
  const content = (
    <div
      className={`${row ? 'w-full sm:w-44' : spec.kind === 'timezone' ? 'max-w-md' : 'max-w-xs'} relative`}
    >
      {spec.kind === 'money' && (
        <span
          aria-hidden
          className="pointer-events-none absolute left-3 top-3.5 text-sm text-slate-500"
        >
          $
        </span>
      )}
      <input
        id={id}
        aria-label={spec.label}
        list={spec.kind === 'timezone' ? 'policy-timezones' : undefined}
        inputMode={spec.kind === 'timezone' ? undefined : 'decimal'}
        className={`${inputStyle} h-11 rounded-lg tabular-nums ${spec.kind === 'money' ? 'pl-7 pr-12' : spec.unit ? 'pr-24' : ''} ${error ? fieldInvalid : ''}`}
        placeholder={
          spec.kind === 'timezone' ? 'America/Guayaquil' : 'Sin configurar'
        }
        value={string}
        aria-invalid={!!error}
        aria-describedby={`${descriptionId} ${id}-error`}
        onChange={(e) => onChange(e.target.value)}
      />
      {(spec.kind === 'money' || spec.unit) && (
        <span
          aria-hidden
          className="pointer-events-none absolute right-3 top-3.5 text-xs text-slate-500"
        >
          {spec.kind === 'money' ? 'USD' : spec.unit}
        </span>
      )}
    </div>
  );
  return (
    <div
      data-dependent={dependent ? (dependent.active ? 'active' : 'inactive') : undefined}
      className={
        dependent
          ? `rounded-lg border border-slate-200 p-4 sm:col-span-2 ${dependent.active ? 'bg-white' : 'bg-slate-50'}`
          : row
            ? 'grid items-start gap-3 py-4 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_11rem]'
            : spec.kind === 'timezone'
              ? 'sm:col-span-2'
              : ''
      }
    >
      <div>
        <label htmlFor={id} className="block text-sm font-medium text-ink">
          {spec.label}
          {marker}
        </label>
        {row && (
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            {spec.description}
          </p>
        )}
      </div>
      <div className={row ? '' : 'mt-1'}>
        {content}
        <p
          id={`${id}-error`}
          role={error ? 'alert' : undefined}
          className="mt-1 text-xs text-rose-700"
        >
          {error}
        </p>
        <p
          id={descriptionId}
          className="mt-1 text-xs leading-relaxed text-slate-500"
        >
          {!row && spec.description}
          {extra && <span className="block">{extra}</span>}
          {equivalence && (
            <span className="block">Equivalente a {equivalence}.</span>
          )}
        </p>
      </div>
      {spec.kind === 'timezone' && (
        <datalist id="policy-timezones">
          {timezoneOptions(string).map((zone) => (
            <option key={zone} value={zone} />
          ))}
        </datalist>
      )}
    </div>
  );
}
// Solo referencia: no es un simulador ni una transacción; no altera el borrador.
function LoyaltyExample({ rate, amount }: { rate: string; amount: string }) {
  const example = loyaltyExample(rate, amount);
  if (!example) return null;
  const money = new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(example.amount);
  return (
    <div
      aria-label="Ejemplo de acumulación"
      className="rounded-lg bg-slate-50 p-4 text-sm sm:col-span-2"
    >
      <p className="text-xs font-medium text-slate-600">Ejemplo de acumulación</p>
      <p className="mt-2 flex flex-wrap items-center gap-x-3 text-ink tabular-nums">
        <span>{money}</span>
        <span aria-hidden>→</span>
        <span className="font-semibold">
          {example.points} {example.points === 1 ? 'punto' : 'puntos'}
        </span>
      </p>
      <p className="mt-2 text-xs leading-relaxed text-slate-500">
        Equivalencia ilustrativa: los puntos se redondean hacia abajo y se
        calculan con la tasa de la política vigente cuando se creó la solicitud.
      </p>
    </div>
  );
}
function timezoneOptions(current: string) {
  return [
    ...new Set([
      current,
      'America/Guayaquil',
      'UTC',
      ...(typeof Intl.supportedValuesOf === 'function'
        ? Intl.supportedValuesOf('timeZone')
        : []),
    ]),
  ].filter(Boolean);
}

// La actualización conserva el tipo original de cada control y un único borrador.
export function updateDraft(
  draft: PolicyForm,
  key: Parameter,
  value: string | boolean | null,
): PolicyForm {
  if (key === 'taxIncluded')
    return { ...draft, taxIncluded: value as boolean | null };
  if (typeof value === 'boolean')
    return { ...draft, [key as FlagField]: value };
  return { ...draft, [key as NumberField | 'timezone']: String(value ?? '') };
}

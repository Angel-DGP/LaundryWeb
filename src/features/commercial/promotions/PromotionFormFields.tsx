import { useId, useRef, type ReactNode } from 'react';
import { field } from '../../../shared/ui/controls';
import type { DiscountType, Promotion } from '../../../types';

/** Valores del formulario: una sola fuente para el guardado y la vista previa. */
export interface PromotionFormValues {
  name: string;
  code: string;
  description: string;
  discountType: DiscountType;
  discountValue: number;
  minOrderAmount: number;
  /** 0 = sin límite (misma convención que antes). */
  usageLimit: number;
  /** 0 = sin límite (misma convención que antes). */
  maxUsesPerCustomer: number;
  firstOrderOnly: boolean;
  startDate: string;
  endDate: string;
  status: Promotion['status'];
}

type Change = <K extends keyof PromotionFormValues>(key: K, value: PromotionFormValues[K]) => void;
type SectionProps = { values: PromotionFormValues; onChange: Change };

const label = 'block text-[13px] font-semibold text-slate-700';
const hint = 'mt-1 text-xs text-subtle';

function Section({ title, children, first = false }: { title: string; children: ReactNode; first?: boolean }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={first ? 'space-y-4' : 'space-y-4 border-t border-slate-200/80 pt-6'}>
      <h3 id={id} className="text-sm font-semibold text-ink">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Campo con label asociado. */
function Field({ label: text, children, help }: { label: string; children: (id: string) => ReactNode; help?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={label}>
        {text}
      </label>
      {children(id)}
      {help && <p className={hint}>{help}</p>}
    </div>
  );
}

const number = (raw: string, parse: (v: string) => number) => parse(raw) || 0;

export function GeneralFields({ values, onChange, editing }: SectionProps & { editing: boolean }) {
  return (
    <Section title="Información general" first>
      <Field label="Nombre de la campaña *">
        {(id) => (
          <input
            id={id}
            type="text"
            required
            value={values.name}
            onChange={(e) => onChange('name', e.target.value)}
            className={field}
          />
        )}
      </Field>
      <Field
        label="Código promocional *"
        help={editing ? 'El código no se puede cambiar después de crear la promoción.' : 'Se guarda en mayúsculas.'}
      >
        {(id) => (
          <input
            id={id}
            type="text"
            required
            readOnly={editing}
            value={values.code}
            onChange={(e) => onChange('code', e.target.value.toUpperCase())}
            className={`${field} font-mono font-bold tracking-wider ${editing ? 'cursor-not-allowed text-slate-500' : ''}`}
          />
        )}
      </Field>
      <Field label="Descripción" help="Se muestra completa en el detalle de la promoción.">
        {(id) => (
          <textarea
            id={id}
            rows={3}
            value={values.description}
            onChange={(e) => onChange('description', e.target.value)}
            className={`${field} resize-y`}
          />
        )}
      </Field>
    </Section>
  );
}

export function DiscountFields({ values, onChange, editing }: SectionProps & { editing: boolean }) {
  const percent = values.discountType === 'PERCENTAGE';
  return (
    <Section title="Descuento">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tipo de descuento" help={editing ? 'No se puede cambiar al editar.' : undefined}>
          {(id) => (
            <select
              id={id}
              value={values.discountType}
              disabled={editing}
              onChange={(e) => onChange('discountType', e.target.value as DiscountType)}
              className={`${field} disabled:cursor-not-allowed disabled:text-slate-500`}
            >
              <option value="PERCENTAGE">Porcentaje</option>
              <option value="FIXED">Monto fijo</option>
            </select>
          )}
        </Field>
        <Field label={percent ? 'Porcentaje de descuento *' : 'Monto del descuento *'}>
          {(id) => (
            <div className="relative">
              {!percent && <Unit side="left">$</Unit>}
              <input
                id={id}
                type="number"
                step="0.5"
                required
                value={values.discountValue}
                onChange={(e) => onChange('discountValue', number(e.target.value, parseFloat))}
                className={`${field} font-mono ${percent ? 'pr-9' : 'pl-8'}`}
              />
              {percent && <Unit side="right">%</Unit>}
            </div>
          )}
        </Field>
      </div>
      <Field label="Monto mínimo del pedido" help="Con 0 se aplica a cualquier monto.">
        {(id) => (
          <div className="relative sm:max-w-[calc(50%-0.5rem)]">
            <Unit side="left">$</Unit>
            <input
              id={id}
              type="number"
              min={0}
              step="0.01"
              value={values.minOrderAmount}
              onChange={(e) => onChange('minOrderAmount', number(e.target.value, parseFloat))}
              className={`${field} pl-8 font-mono`}
            />
          </div>
        )}
      </Field>
    </Section>
  );
}

function Unit({ side, children }: { side: 'left' | 'right'; children: ReactNode }) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute top-1/2 mt-0.5 -translate-y-1/2 text-sm text-slate-500 ${
        side === 'left' ? 'left-3.5' : 'right-3.5'
      }`}
    >
      {children}
    </span>
  );
}

/** Número con la opción "Sin límite" (que guarda 0, como antes). */
function LimitField({
  label: text,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange(value: number): void;
}) {
  const id = useId();
  const last = useRef(value > 0 ? value : 1);
  const unlimited = value <= 0;
  return (
    <div>
      <label htmlFor={id} className={label}>
        {text}
      </label>
      <input
        id={id}
        type="number"
        min={1}
        disabled={unlimited}
        value={unlimited ? '' : value}
        placeholder={unlimited ? 'Sin límite' : undefined}
        onChange={(e) => {
          const next = number(e.target.value, (v) => parseInt(v, 10));
          if (next > 0) last.current = next;
          onChange(next);
        }}
        className={`${field} font-mono disabled:cursor-not-allowed disabled:bg-slate-100 disabled:placeholder:text-slate-500`}
      />
      <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
        <input
          type="checkbox"
          checked={unlimited}
          onChange={(e) => onChange(e.target.checked ? 0 : last.current)}
          className="size-4 accent-primary"
        />
        Sin límite
      </label>
    </div>
  );
}

export function LimitFields({ values, onChange }: SectionProps) {
  return (
    <Section title="Límites y elegibilidad">
      <div className="grid gap-4 sm:grid-cols-2">
        <LimitField label="Límite total de usos" value={values.usageLimit} onChange={(v) => onChange('usageLimit', v)} />
        <LimitField
          label="Usos por cliente"
          value={values.maxUsesPerCustomer}
          onChange={(v) => onChange('maxUsesPerCustomer', v)}
        />
      </div>
      <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={values.firstOrderOnly}
          onChange={(e) => onChange('firstOrderOnly', e.target.checked)}
          className="size-4 accent-primary"
        />
        Solo para la primera orden del cliente
      </label>
    </Section>
  );
}

export function ValidityFields({ values, onChange, editing }: SectionProps & { editing: boolean }) {
  return (
    <Section title="Vigencia">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Fecha de inicio">
          {(id) => (
            <input
              id={id}
              type="date"
              value={values.startDate}
              onChange={(e) => onChange('startDate', e.target.value)}
              className={`${field} font-mono`}
            />
          )}
        </Field>
        <Field label="Fecha de fin">
          {(id) => (
            <input
              id={id}
              type="date"
              value={values.endDate}
              onChange={(e) => onChange('endDate', e.target.value)}
              className={`${field} font-mono`}
            />
          )}
        </Field>
      </div>
      {editing && (
        <Field label="Estado">
          {(id) => (
            <select
              id={id}
              value={values.status}
              onChange={(e) => onChange('status', e.target.value as Promotion['status'])}
              className={`${field} sm:max-w-[calc(50%-0.5rem)]`}
            >
              <option value="ACTIVE">Activa</option>
              <option value="PAUSED">Pausada</option>
            </select>
          )}
        </Field>
      )}
    </Section>
  );
}

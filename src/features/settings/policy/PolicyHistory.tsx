import { useState } from 'react';
import { Eye } from 'lucide-react';
import { Modal } from '../../../shared/ui/Modal';
import { btnSecondary, focusRing } from '../../../shared/ui/controls';
import {
  TablePagination,
  usePagination,
} from '../../../shared/ui/TablePagination';
import { formFromPolicy, type Policy } from '../../../services/api/policyApi';
import {
  CATEGORIES,
  displayValue,
  policyChanges,
  policyDate,
} from './settingsModel';

export function PolicyHistory({
  rows,
  loading,
  error,
  retry,
}: {
  rows: Policy[];
  loading: boolean;
  error: string;
  retry(): void;
}) {
  const pages = usePagination(rows, 'policy-history');
  const [selected, setSelected] = useState<Policy | null>(null);
  return (
    <div className="space-y-4">
      {loading ? (
        <SettingsSkeleton />
      ) : error ? (
        <SettingsError
          title="No se pudo cargar el historial."
          error={error}
          retry={retry}
        />
      ) : !rows.length ? (
        <p className="rounded-lg bg-slate-50 p-5 text-sm text-slate-500">
          Todavía no hay versiones publicadas.
        </p>
      ) : (
        <>
          <div className="max-w-full overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[560px] text-left text-sm">
              <caption className="sr-only">
                Historial de la política de negocio
              </caption>
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  {[
                    'Versión',
                    'Fecha de publicación',
                    'Motivo',
                    'Estado',
                    'Detalle',
                  ].map((label) => (
                    <th
                      key={label}
                      scope="col"
                      className="px-4 py-3 font-medium"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pages.rows.map((p) => (
                  <tr key={p.id} className="border-t border-slate-100">
                    <th
                      scope="row"
                      className="px-4 py-3 font-semibold tabular-nums text-ink"
                    >
                      V{p.version}
                    </th>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      {policyDate(p.createdAt, p.timezone)}
                    </td>
                    <td className="max-w-xs break-words px-4 py-3 text-sm text-slate-600">
                      {p.reason || '—'}
                    </td>
                    <td className="px-4 py-3">
                      {p.active ? (
                        <span className="rounded-md bg-emerald-50 px-2 py-1 text-xs text-emerald-800">
                          Vigente
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">
                          Reemplazada
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        aria-label={`Ver detalle de versión ${p.version}`}
                        className={`rounded-lg p-2 text-primary hover:bg-slate-50 ${focusRing}`}
                        onClick={() => setSelected(p)}
                      >
                        <Eye size={17} aria-hidden />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination pagination={pages} label="versiones" />
        </>
      )}
      {selected && (
        <VersionDrawer
          policy={selected}
          previous={rows.find((p) => p.version === selected.version - 1)}
          close={() => setSelected(null)}
        />
      )}
    </div>
  );
}
function VersionDrawer({
  policy,
  previous,
  close,
}: {
  policy: Policy;
  previous?: Policy;
  close(): void;
}) {
  const form = formFromPolicy(policy);
  const changes = previous ? policyChanges(formFromPolicy(previous), form) : [];
  return (
    <Modal
      variant="drawer"
      narrow
      title={`Versión ${policy.version}`}
      description={policyDate(policy.createdAt, policy.timezone)}
      onClose={close}
    >
      <div className="space-y-6 p-5 sm:p-6">
        <div>
          <span className="text-xs font-medium text-primary">
            {policy.active ? 'Vigente' : 'Reemplazada'} · Solo lectura
          </span>
          <p className="mt-2 break-words text-sm text-slate-600">
            {policy.reason || 'Sin motivo registrado'}
          </p>
        </div>
        {previous && (
          <details className="text-sm">
            <summary
              className={`cursor-pointer rounded font-medium text-primary ${focusRing}`}
            >
              Cambios respecto a V{previous.version} ({changes.length})
            </summary>
            <dl className="mt-3 space-y-3">
              {changes.map(({ field, before, after }) => (
                <div key={field.key}>
                  <dt className="text-xs text-slate-500">{field.label}</dt>
                  <dd className="mt-1 text-sm">
                    {displayValue(field, before)} → {displayValue(field, after)}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        )}
        {CATEGORIES.map((category) => (
          <section key={category.id} className="border-t border-slate-200 pt-4">
            <h3 className="text-sm font-semibold text-ink">{category.label}</h3>
            <dl className="mt-3 space-y-3">
              {category.groups
                .flatMap((g) => g.fields)
                .map((spec) => (
                  <div
                    key={spec.key}
                    className="flex flex-wrap justify-between gap-2 text-xs"
                  >
                    <dt className="max-w-60 text-slate-500">{spec.label}</dt>
                    <dd className="font-medium text-ink">
                      {displayValue(spec, form[spec.key])}
                    </dd>
                  </div>
                ))}
            </dl>
          </section>
        ))}
      </div>
      <footer className="sticky bottom-0 border-t border-slate-200 bg-white p-5 text-right">
        <button type="button" className={btnSecondary} onClick={close}>
          Cerrar detalle
        </button>
      </footer>
    </Modal>
  );
}
export function SettingsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Cargando configuración"
      className="space-y-5 motion-safe:animate-pulse"
    >
      <div className="h-6 w-48 rounded bg-slate-100" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-20 rounded-lg bg-slate-100" />
      ))}
    </div>
  );
}
export function SettingsError({
  title,
  error,
  retry,
}: {
  title: string;
  error: string;
  retry(): void;
}) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
    >
      <p className="font-medium">{title}</p>
      <p className="mt-1">{error}</p>
      <button type="button" className={`${btnSecondary} mt-3`} onClick={retry}>
        Reintentar
      </button>
    </div>
  );
}

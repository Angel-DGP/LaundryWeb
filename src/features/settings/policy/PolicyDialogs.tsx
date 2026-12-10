import { Fragment, type FormEvent } from 'react';
import { Modal } from '../../../shared/ui/Modal';
import { btnPrimary, btnSecondary, field } from '../../../shared/ui/controls';
import { type PolicyChange, CATEGORIES, displayValue } from './settingsModel';

export function PublishPolicyDialog({
  version,
  changes,
  reason,
  reasonError,
  error,
  busy,
  conflict,
  onReason,
  close,
  publish,
  loadLatest,
}: {
  version?: number;
  changes: PolicyChange[];
  reason: string;
  reasonError?: string;
  error: string;
  busy: boolean;
  conflict: boolean;
  onReason(value: string): void;
  close(): void;
  publish(): void;
  loadLatest(): void;
}) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy) publish();
  };
  return (
    <Modal
      title="Publicar configuración"
      description="Revisa los cambios antes de continuar."
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form onSubmit={submit} noValidate className="space-y-5 p-5 sm:p-6">
        <p className="text-sm text-slate-600">
          {version ? `Versión de base: ${version}` : 'Primera configuración'}{' '}
          <span className="mx-2 text-slate-300">·</span>
          {changes.length}{' '}
          {changes.length === 1
            ? 'parámetro modificado'
            : 'parámetros modificados'}
        </p>
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[380px] text-left text-sm">
            <caption className="sr-only">Resumen de cambios</caption>
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2">Configuración</th>
                <th className="px-3 py-2">Anterior</th>
                <th className="px-3 py-2">Nuevo</th>
              </tr>
            </thead>
            <tbody>
              {CATEGORIES.map((category) => {
                const rows = changes.filter(
                  (c) => c.field.category === category.id,
                );
                return (
                  rows.length > 0 && (
                    <Fragment key={category.id}>
                      <tr>
                        <th
                          colSpan={3}
                          className="border-t border-slate-100 bg-slate-50/60 px-3 py-2 text-xs font-semibold text-ink"
                        >
                          {category.label}
                        </th>
                      </tr>
                      {rows.map(({ field: spec, before, after }) => (
                        <tr
                          key={spec.key}
                          className="border-t border-slate-100"
                        >
                          <th
                            scope="row"
                            className="px-3 py-3 text-sm font-normal text-slate-600"
                          >
                            {spec.label}
                          </th>
                          <td className="px-3 py-3 text-xs text-slate-500">
                            {displayValue(spec, before)}
                          </td>
                          <td className="px-3 py-3 text-xs font-medium text-ink">
                            {displayValue(spec, after)}
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  )
                );
              })}
            </tbody>
          </table>
        </div>
        <div>
          <label
            htmlFor="policy-reason"
            className="text-sm font-medium text-ink"
          >
            Motivo del cambio
          </label>
          <textarea
            id="policy-reason"
            rows={3}
            maxLength={500}
            value={reason}
            className={field}
            disabled={busy}
            aria-invalid={!!reasonError}
            aria-describedby="policy-reason-error"
            placeholder="Describe el motivo de esta actualización..."
            onChange={(e) => onReason(e.target.value)}
          />
          {reasonError && (
            <p
              id="policy-reason-error"
              role="alert"
              className="mt-1 text-xs text-rose-700"
            >
              {reasonError}
            </p>
          )}
        </div>
        <p className="text-xs leading-relaxed text-slate-500">
          La publicación actualizará las políticas globales del servidor. Las
          solicitudes existentes conservan la versión con la que se crearon.
        </p>
        {error && (
          <div
            role="alert"
            className="rounded-lg bg-rose-50 p-3 text-sm text-rose-900"
          >
            <p>{error}</p>
            {conflict && (
              <button
                type="button"
                disabled={busy}
                className={`${btnSecondary} mt-3`}
                onClick={loadLatest}
              >
                Cargar versión vigente
              </button>
            )}
          </div>
        )}
        <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
          <button
            type="button"
            className={btnSecondary}
            disabled={busy}
            onClick={close}
          >
            Volver a editar
          </button>
          <button
            type="submit"
            className={btnPrimary}
            disabled={busy || conflict || !changes.length}
          >
            {busy ? 'Publicando...' : 'Confirmar publicación'}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
export function DiscardPolicyDialog({
  count,
  latest,
  close,
  confirm,
}: {
  count: number;
  latest: boolean;
  close(): void;
  confirm(): void;
}) {
  return (
    <Modal narrow title="¿Descartar los cambios?" onClose={close}>
      <div className="space-y-5 p-5 sm:p-6">
        <p className="text-sm leading-relaxed text-slate-600">
          Tienes {count}{' '}
          {count === 1 ? 'cambio pendiente' : 'cambios pendientes'} que todavía
          no se han publicado. Si continúas, se perderán las modificaciones
          realizadas.
          {latest
            ? ' Se cargará la versión vigente detectada en el servidor.'
            : ''}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={btnSecondary} onClick={close}>
            Continuar editando
          </button>
          <button type="button" className={btnPrimary} onClick={confirm}>
            Descartar cambios
          </button>
        </div>
      </div>
    </Modal>
  );
}
export function LeavePolicyDialog({
  stay,
  leave,
}: {
  stay(): void;
  leave(): void;
}) {
  return (
    <Modal narrow title="Tienes cambios sin publicar" onClose={stay}>
      <div className="space-y-5 p-5 sm:p-6">
        <p className="text-sm leading-relaxed text-slate-600">
          Si sales de este apartado, perderás las modificaciones realizadas.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={btnSecondary} onClick={stay}>
            Permanecer aquí
          </button>
          <button type="button" className={btnPrimary} onClick={leave}>
            Salir sin publicar
          </button>
        </div>
      </div>
    </Modal>
  );
}

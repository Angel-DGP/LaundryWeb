import React, { useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { Modal } from '../../../shared/ui/Modal';
import { btnDanger, btnSecondary, field } from '../../../shared/ui/controls';
import type { Order } from '../../../types';
import { useApp } from '../../../context/AppContext';
import {
  createIncident,
  INCIDENT_SEVERITY_LABEL,
  uploadIncidentPhoto,
  upsertIncident,
  type ServerIncidentPhoto,
  type ServerIncidentSeverity,
} from '../../../services/api/incidentsApi';

interface IncidentModalProps {
  order: Order;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  /** Abre con "Retener la solicitud" marcado (retención para revisión técnica). */
  defaultHold?: boolean;
  /**
   * Si es false, oculta la casilla de retención y nunca envía holdOrder.
   * Default true (compatible hacia atrás). Usado por el detalle en etapas de planta (T-08d / T-07).
   */
  allowHold?: boolean;
}

const TYPES: { value: string; label: string }[] = [
  { value: 'MANCHA_PERSISTENTE', label: 'Mancha persistente' },
  { value: 'PRENDA_DANADA', label: 'Prenda dañada previa o en proceso' },
  { value: 'PERDIDA_PARCIAL', label: 'Pérdida o discrepancia de prendas' },
  { value: 'DIRECCION_ERRONEA', label: 'Dirección errónea o inaccesible' },
  { value: 'CLIENTE_AUSENTE', label: 'Cliente ausente' },
  { value: 'RETRASO_OPERACIONAL', label: 'Retraso operacional o falla de vehículo' },
  { value: 'OTRO', label: 'Otro motivo' },
];

const SEVERITIES: { value: ServerIncidentSeverity; hint: string }[] = [
  { value: 'LOW', hint: 'informativa' },
  { value: 'MEDIUM', hint: 'aviso al cliente' },
  { value: 'HIGH', hint: 'requiere decisión' },
  { value: 'CRITICAL', hint: 'bloquea el flujo' },
];

// Registra la incidencia en el servidor. Si se retiene, la solicitud queda en INCIDENT y vuelve
// a su etapa al resolverse desde Incidencias.
export const IncidentModal: React.FC<IncidentModalProps> = ({
  order,
  isOpen,
  onClose,
  onSuccess,
  defaultHold = false,
  allowHold = true,
}) => {
  const { showToast } = useApp();
  const [type, setType] = useState(TYPES[0].value);
  const [severity, setSeverity] = useState<ServerIncidentSeverity>('MEDIUM');
  const [description, setDescription] = useState('');
  const [holdOrder, setHoldOrder] = useState(allowHold && defaultHold);
  const [files, setFiles] = useState<File[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;
  const label = order.trackingNumber || order.id;
  const willHold = allowHold && holdOrder;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) return;
    setIsSubmitting(true);
    setError('');
    try {
      const created = await createIncident({
        orderId: order.id,
        type,
        severity,
        description: description.trim(),
        holdOrder: willHold,
      });
      const uploadedPhotos: ServerIncidentPhoto[] = [];
      for (const photoFile of files) {
        uploadedPhotos.push(await uploadIncidentPhoto(created.id, photoFile));
      }
      upsertIncident({
        ...created,
        photos: [...(created.photos ?? []), ...uploadedPhotos],
      });
      showToast({
        type: 'success',
        title: 'Incidencia registrada',
        message: willHold
          ? `La solicitud ${label} queda retenida hasta resolver la incidencia.`
          : `Se abrió una incidencia en la solicitud ${label}.`,
      });
      setDescription('');
      setFiles([]);
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la incidencia.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Diálogo compartido (`<dialog>` nativo): foco atrapado, Escape, foco inicial y devolución del foco.
  return (
    <Modal
      narrow
      title={defaultHold ? 'Retener solicitud para revisión' : 'Registrar incidencia operacional'}
      description={`Solicitud ${label}`}
      onClose={onClose}
    >
        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-sm sm:p-6">
          <label className="block font-medium text-slate-700">
            Tipo de incidencia *
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className={field}
            >
              {TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block font-medium text-slate-700">
            Severidad *
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as ServerIncidentSeverity)}
              className={field}
            >
              {SEVERITIES.map((s) => (
                <option key={s.value} value={s.value}>
                  {INCIDENT_SEVERITY_LABEL[s.value]} ({s.hint})
                </option>
              ))}
            </select>
          </label>

          <label className="block font-medium text-slate-700">
            Descripción del caso *
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              maxLength={1000}
              rows={3}
              placeholder="Qué sucedió, en qué etapa y qué medidas iniciales se tomaron"
              className={field}
            />
          </label>

          <div className="space-y-2">
            <label className="block font-medium text-slate-700">
              Fotos de la incidencia (opcional, máx. 10)
              <span className="mt-1.5 flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                <ImagePlus className="h-4 w-4 text-sky-700" />
                Adjuntar imágenes (JPEG, PNG o WebP)
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const selected = Array.from(e.target.files ?? []);
                    if (selected.length) {
                      setFiles((prev) => [...prev, ...selected].slice(0, 10));
                    }
                    e.target.value = '';
                  }}
                />
              </span>
            </label>
            {files.length > 0 && (
              <ul className="space-y-1">
                {files.map((f, idx) => (
                  <li
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate text-slate-700">{f.name}</span>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-600"
                      aria-label={`Quitar ${f.name}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {allowHold ? (
            <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
              <input
                type="checkbox"
                checked={holdOrder}
                onChange={(e) => setHoldOrder(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <span className="block font-bold">Retener la solicitud</span>
                La solicitud no avanza hasta resolver la incidencia y luego vuelve a su etapa actual.
              </span>
            </label>
          ) : null}

          {error && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-900">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button type="button" onClick={onClose} className={btnSecondary}>
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !description.trim()}
              className={btnDanger}
            >
              {isSubmitting ? 'Registrando...' : 'Abrir incidencia'}
            </button>
          </div>
        </form>
    </Modal>
  );
};

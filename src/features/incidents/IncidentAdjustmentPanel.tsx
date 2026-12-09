import React, { useEffect, useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import {
  applyIncidentAdjustment,
  type ServerIncident,
} from '../../services/api/incidentsApi';
import { getOrder, type BackendOrderDetail } from '../../services/api/ordersApi';
import { useApp } from '../../context/AppContext';
import { btnPrimary, btnSecondary, field } from '../../shared/ui/controls';

interface IncidentAdjustmentPanelProps {
  incident: ServerIncident;
  onApplied: (updatedIncident: ServerIncident) => void;
  onCancel: () => void;
}

const num = (v: number | string | undefined) => Number(v) || 0;

export const IncidentAdjustmentPanel: React.FC<IncidentAdjustmentPanelProps> = ({
  incident,
  onApplied,
  onCancel,
}) => {
  const { showToast } = useApp();
  const [order, setOrder] = useState<BackendOrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [itemQuantities, setItemQuantities] = useState<Record<string, number>>({});
  const [removedExtras, setRemovedExtras] = useState<Record<string, boolean>>({});
  const [discountInput, setDiscountInput] = useState('');
  const [customerMessage, setCustomerMessage] = useState('');
  const [internalReason, setInternalReason] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    void getOrder(incident.orderId)
      .then((detail) => {
        if (!alive) return;
        setOrder(detail);
        const initialQty: Record<string, number> = {};
        for (const item of detail.items ?? []) {
          initialQty[item.id] = item.quantity;
        }
        setItemQuantities(initialQty);
      })
      .catch((err) => {
        if (alive) {
          setError(err instanceof Error ? err.message : 'No se pudo cargar el pedido.');
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [incident.orderId]);

  const preview = useMemo(() => {
    if (!order) return null;
    let itemsReduction = 0;
    const itemChanges: { orderItemId: string; newQuantity: number }[] = [];
    for (const item of order.items ?? []) {
      const nextQty = itemQuantities[item.id] ?? item.quantity;
      if (nextQty < item.quantity) {
        itemsReduction += num(item.unitPrice) * (item.quantity - nextQty);
        itemChanges.push({ orderItemId: item.id, newQuantity: nextQty });
      }
    }
    let extrasReduction = 0;
    const removeExtraIds: string[] = [];
    for (const extra of order.extras ?? []) {
      if (removedExtras[extra.id]) {
        extrasReduction += num(extra.price);
        removeExtraIds.push(extra.id);
      }
    }
    const directDiscount = Math.max(0, Number(discountInput) || 0);
    const totalRequested = itemsReduction + extrasReduction + directDiscount;
    const currentTotal = num(order.total);
    const effectiveReduction = Math.min(currentTotal, Number(totalRequested.toFixed(2)));
    const newTotal = Math.max(0, Number((currentTotal - effectiveReduction).toFixed(2)));
    const amountPaid = num(order.amountPaid);
    const estimatedRefund = Math.max(0, Number((amountPaid - newTotal).toFixed(2)));
    return {
      itemChanges,
      removeExtraIds,
      directDiscount,
      effectiveReduction,
      currentTotal,
      newTotal,
      amountPaid,
      estimatedRefund,
    };
  }, [order, itemQuantities, removedExtras, discountInput]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || !preview || preview.effectiveReduction <= 0) return;
    if (!customerMessage.trim() || !internalReason.trim()) return;
    setSubmitting(true);
    try {
      const res = await applyIncidentAdjustment(incident.id, {
        expectedVersion: order.version,
        ...(preview.directDiscount > 0 ? { discountAmount: preview.directDiscount } : {}),
        ...(preview.itemChanges.length > 0 ? { itemChanges: preview.itemChanges } : {}),
        ...(preview.removeExtraIds.length > 0 ? { removeExtraIds: preview.removeExtraIds } : {}),
        customerMessage: customerMessage.trim(),
        internalReason: internalReason.trim(),
      });
      const refund = num(res.refundAmount);
      showToast({
        type: 'success',
        title: 'Pedido actualizado por incidencia',
        message:
          refund > 0
            ? `Se descontó $${preview.effectiveReduction.toFixed(2)} y se acreditó $${refund.toFixed(2)} a la billetera del cliente.`
            : `Nuevo total del pedido: $${num(res.order.total).toFixed(2)}.`,
      });
      onApplied(res.incident);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'No se pudo aplicar el descuento',
        message: err instanceof Error ? err.message : 'Intenta de nuevo.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <p className="rounded-xl border border-slate-200 p-4 text-xs text-slate-500">Cargando detalle del pedido...</p>;
  }
  if (error || !order || !preview) {
    return (
      <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
        {error || 'No se pudo cargar el pedido.'}
      </p>
    );
  }
  if (['CANCELLED', 'COMPLETED'].includes(order.status)) {
    return (
      <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
        El pedido está en estado {order.status} y ya no admite modificaciones de precio.
      </p>
    );
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-4 rounded-xl border border-sky-200 bg-sky-50/50 p-4 text-xs"
    >
      <div className="flex items-center gap-2 font-semibold text-sky-950">
        <Calculator className="h-4 w-4 text-sky-700" />
        Modificar pedido y descontar del precio final
      </div>

      {(order.items?.length ?? 0) > 0 && (
        <div className="space-y-2">
          <p className="font-semibold text-slate-700">Reducir o quitar prendas del pedido</p>
          <div className="space-y-1.5">
            {order.items!.map((item) => {
              const qty = itemQuantities[item.id] ?? item.quantity;
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                >
                  <div>
                    <span className="font-medium text-slate-800">
                      {item.garment?.name ?? 'Prenda'} ({item.service?.name ?? 'Servicio'})
                    </span>
                    <span className="ml-2 text-slate-500">
                      ${num(item.unitPrice).toFixed(2)} c/u · actual: {item.quantity}
                    </span>
                  </div>
                  <label className="flex items-center gap-2 text-slate-600">
                    Nueva cant.:
                    <input
                      type="number"
                      min={0}
                      max={item.quantity}
                      value={qty}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(item.quantity, Number(e.target.value) || 0));
                        setItemQuantities((prev) => ({ ...prev, [item.id]: val }));
                      }}
                      className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center font-semibold"
                    />
                  </label>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {(order.extras?.length ?? 0) > 0 && (
        <div className="space-y-2">
          <p className="font-semibold text-slate-700">Quitar servicios extra no realizados</p>
          <div className="space-y-1.5">
            {order.extras!.map((ex) => (
              <label
                key={ex.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2"
              >
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(removedExtras[ex.id])}
                    onChange={(e) =>
                      setRemovedExtras((prev) => ({ ...prev, [ex.id]: e.target.checked }))
                    }
                  />
                  <span className="font-medium text-slate-800">
                    {ex.extra?.name ?? 'Extra'}
                  </span>
                </span>
                <span className="font-semibold text-slate-700">-${num(ex.price).toFixed(2)}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block font-medium text-slate-700">
          Descuento adicional directo ($)
          <input
            type="number"
            min="0"
            step="0.01"
            value={discountInput}
            onChange={(e) => setDiscountInput(e.target.value)}
            placeholder="0.00"
            className={field}
          />
        </label>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-slate-500">
            Total actual: <strong className="text-slate-900">${preview.currentTotal.toFixed(2)}</strong>
          </p>
          <p className="text-rose-700">
            Descuento por incidencia: <strong>-${preview.effectiveReduction.toFixed(2)}</strong>
          </p>
          <p className="text-emerald-800">
            Nuevo total: <strong>${preview.newTotal.toFixed(2)}</strong>
          </p>
          {preview.estimatedRefund > 0 && (
            <p className="mt-1 font-semibold text-sky-800">
              Reembolso automático a billetera: +${preview.estimatedRefund.toFixed(2)}
            </p>
          )}
        </div>
      </div>

      <label className="block font-medium text-slate-700">
        Mensaje visible para el cliente *
        <input
          type="text"
          required
          maxLength={300}
          value={customerMessage}
          onChange={(e) => setCustomerMessage(e.target.value)}
          placeholder="Ej. Descuento por prenda no procesada en planta"
          className={field}
        />
      </label>

      <label className="block font-medium text-slate-700">
        Motivo interno (auditoría) *
        <input
          type="text"
          required
          maxLength={300}
          value={internalReason}
          onChange={(e) => setInternalReason(e.target.value)}
          placeholder="Ej. Incidencia confirmada con fotos de evidencia"
          className={field}
        />
      </label>

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={btnSecondary}>
          Cancelar
        </button>
        <button
          type="submit"
          disabled={
            submitting ||
            preview.effectiveReduction <= 0 ||
            !customerMessage.trim() ||
            !internalReason.trim()
          }
          className={btnPrimary}
        >
          {submitting ? 'Aplicando...' : 'Aplicar cambio y restar del total'}
        </button>
      </div>
    </form>
  );
};

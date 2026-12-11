import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  User,
  Phone,
  Mail,
  Receipt,
  CreditCard,
  CheckCircle2,
  LoaderCircle,
  AlertCircle,
  Tag,
} from 'lucide-react';
import type { Order } from '../../../types';
import { PaginatedTable } from '../../../shared/ui/TablePagination';
import {
  listAdjustments,
  type StaffAdjustment,
} from '../../../services/api/plantApi';
import { paymentMethodLabel } from '../../../services/api/ordersApi';
import { Modal } from '../../../shared/ui/Modal';
import { btnPrimary, btnSecondary } from '../../../shared/ui/controls';
import { serviceQuantity } from '../model/requestPresentation';

interface OrderInfoTabProps {
  order: Order;
  onRefresh: () => void;
  confirmingPayment: boolean;
  onConfirmPayment: () => Promise<void>;
}

const ADJ_STATUS: Record<StaffAdjustment['status'], string> = {
  PENDING_CUSTOMER: 'Pendiente del cliente',
  APPROVED: 'Aprobado',
  REJECTED: 'Rechazado',
};

function formatAmount(value: string | number): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return '$0.00';
  const sign = n > 0 ? '+' : '';
  return `${sign}$${n.toFixed(2)}`;
}

export const OrderInfoTab: React.FC<OrderInfoTabProps> = ({
  order,
  confirmingPayment,
  onConfirmPayment,
}) => {
  const [adjustments, setAdjustments] = useState<StaffAdjustment[]>([]);
  const [adjState, setAdjState] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [adjError, setAdjError] = useState('');
  const [paymentDialog, setPaymentDialog] = useState(false);
  const paymentSending = useRef(false);
  useEffect(() => {
    if (order.pricing?.paymentStatus === 'PAID') setPaymentDialog(false);
  }, [order.pricing?.paymentStatus]);

  const isServerUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      order.id,
    );

  const loadAdjustments = useCallback(async () => {
    if (!isServerUuid) {
      setAdjustments([]);
      setAdjState('ready');
      return;
    }
    setAdjState('loading');
    setAdjError('');
    try {
      setAdjustments(await listAdjustments(order.id));
      setAdjState('ready');
    } catch (err) {
      setAdjustments([]);
      setAdjError(
        err instanceof Error
          ? err.message
          : 'No se pudieron cargar los ajustes.',
      );
      setAdjState('error');
    }
  }, [order.id, isServerUuid]);

  useEffect(() => {
    void loadAdjustments();
  }, [loadAdjustments]);

  const pricing = order.pricing || {
    subtotal: 0,
    discount: 0,
    extrasTotal: 0,
    deliveryFee: 0,
    total: 0,
    currency: 'USD',
    paymentMethod: 'TARJETA',
    paymentStatus: 'PAID',
  };

  const subtotal = pricing.subtotal || 0;
  const extrasTotal = pricing.extrasTotal || 0;
  const deliveryFee = pricing.deliveryFee || 0;
  const discount = pricing.discount || 0;
  const includedWeightLb = pricing.includedWeightLb || 0;
  const adjustmentsTotal = pricing.adjustmentsTotal || 0;
  const total = pricing.total || 0;
  const paid =
    pricing.amountPaid !== undefined
      ? pricing.amountPaid
      : pricing.paymentStatus === 'PAID'
        ? total
        : 0;
  const due =
    pricing.amountDue !== undefined
      ? pricing.amountDue
      : Math.max(0, total - paid);

  // Reconcile financial breakdown cleanly (Solving Audit Finding H-05)
  // baseSum = subtotal + extrasTotal + deliveryFee - discount + adjustmentsTotal
  const baseSum =
    subtotal + extrasTotal + deliveryFee - discount + adjustmentsTotal;
  const difference = Number((total - baseSum).toFixed(2));
  const taxAmount =
    pricing.taxAmount !== undefined
      ? pricing.taxAmount
      : difference > 0
        ? difference
        : 0;

  return (
    <div className="space-y-6">
      {/* Único aviso de pago pendiente de la pestaña, con su única acción (UX-06). La tarjeta de
          pago de abajo solo muestra la forma y el estado. */}
      {pricing.paymentStatus !== 'PAID' && (
        <section
          role="region"
          aria-label="Atención de pago requerido"
          className="detail-payment-alert rounded-xl border border-amber-200 p-4"
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="flex items-center gap-2 text-amber-900 font-bold text-sm">
              <AlertCircle
                className="w-4 h-4 text-amber-600 shrink-0"
                aria-hidden
              />
              <span>Pago pendiente de confirmación</span>
            </h2>
            <span className="px-2.5 py-0.5 text-xs font-bold rounded-full bg-amber-100 text-amber-800 border border-amber-300 tabular-nums">
              {paymentMethodLabel(pricing.paymentMethod)} · Saldo: $
              {due.toFixed(2)}
            </span>
          </div>

          <p className="text-sm text-amber-900">
            {paid > 0 && due > 0
              ? `Falta cobrar el saldo final de $${due.toFixed(2)} tras un ajuste de precio. Confírmalo cuando tesorería lo haya verificado.`
              : pricing.paymentMethod === 'TRANSFERENCIA'
                ? 'Tesorería debe validar el comprobante de transferencia antes de confirmar el pago.'
                : 'Confirma el pago cuando tesorería lo haya verificado.'}
          </p>

          <div className="flex items-center justify-end pt-1">
            <button
              type="button"
              onClick={() => setPaymentDialog(true)}
              disabled={confirmingPayment}
              className="px-4 py-2.5 text-xs font-semibold text-white bg-primary hover:bg-primary-hover disabled:opacity-50 rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
            >
              {confirmingPayment ? (
                <LoaderCircle className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>
                {confirmingPayment
                  ? 'Confirmando pago en servidor...'
                  : 'Confirmar pago verificado'}
              </span>
            </button>
          </div>
        </section>
      )}

      <div className="detail-commerce-grid">
        {/* Customer & Facility Information Card */}
        <section className="commerce-customer bg-white rounded-xl border border-slate-200/90 p-5">
          <h2 className="text-sm font-bold text-ink mb-4 flex items-center gap-2">
            <User className="w-4 h-4 text-primary" />
            <span>Información del Cliente y Sede Operativa</span>
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
            {/* Client Details */}
            <div className="space-y-3">
              <div>
                <span className="text-slate-500 block text-xs">
                  Cliente solicitante
                </span>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="font-bold text-sm text-slate-900">
                    {order.customerName || 'Cliente sin nombre registrado'}
                  </span>
                  <span className="text-xs font-bold text-teal-800 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                    {order.customerPlan
                      ? `Plan ${order.customerPlan}`
                      : 'Sin membresía'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 text-slate-600">
                <Phone className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>{order.customerPhone || 'Teléfono no registrado'}</span>
              </div>

              <div className="flex items-center gap-2 text-slate-600">
                <Mail className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>{order.customerEmail || 'Correo no registrado'}</span>
              </div>
            </div>

            {/* Facility & Logistics Zone */}
            <div className="space-y-3 border-t md:border-t-0 md:border-l border-slate-100 md:pl-6">
              <div>
                <span className="text-slate-500 block text-xs">
                  Sede de procesamiento asignada
                </span>
                <span className="font-bold text-slate-900 text-sm block mt-0.5">
                  {order.facilityName || 'Sede no informada'}
                </span>
              </div>

              <div>
                <span className="text-slate-500 block text-xs">
                  Zona logística
                </span>
                <span className="font-semibold text-slate-700">
                  {order.zoneName || 'Zona no informada'}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Garments and Services Breakdown */}
        <section className="commerce-items bg-white rounded-xl border border-slate-200/90 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-ink flex items-center gap-2">
              <Receipt className="w-4 h-4 text-primary" />
              <span>
                Detalle de Prendas y Servicios ({serviceQuantity(order)})
              </span>
            </h2>
            <span className="text-xs font-semibold text-slate-500">
              Tarifa:{' '}
              {pricing.pricingModel === 'PER_WEIGHT'
                ? 'Por peso'
                : 'Por prenda'}
            </span>
          </div>

          {/* Items Table */}
          {pricing.pricingModel === 'PER_WEIGHT' &&
            pricing.pricePerWeightUnit !== undefined && (
              <p className="text-sm text-subtle">
                Tarifa registrada:{' '}
                <span className="font-medium text-ink">
                  ${pricing.pricePerWeightUnit.toFixed(2)} por{' '}
                  {pricing.weightUnit ?? 'unidad de peso'}
                </span>
              </p>
            )}
          <div className="detail-items-table border border-slate-200 rounded-xl">
            <PaginatedTable
              items={order.items || []}
              label="prendas"
              hideWhenSinglePage
            >
              {(itemRows) => (
                <table className="w-full text-xs text-left">
                  <thead className="bg-surface-muted text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Prenda / Ítem</th>
                      <th className="py-2.5 px-3 text-center">Cant.</th>
                      <th className="py-2.5 px-3 text-right">Unitario</th>
                      <th className="py-2.5 px-3 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {itemRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="py-4 text-center text-slate-500 italic"
                        >
                          Sin ítems detallados individualmente.
                        </td>
                      </tr>
                    ) : (
                      itemRows.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-3">
                            <span className="font-bold text-slate-800">
                              {item.name?.split(' · ')[0] ||
                                'Prenda sin nombre registrado'}
                            </span>
                            {item.name?.includes(' · ') && (
                              <span className="mt-0.5 block text-xs text-subtle">
                                {item.name.split(' · ').slice(1).join(' · ')}
                              </span>
                            )}
                            {item.category && item.category !== 'PRENDAS' && (
                              <span className="block text-xs text-subtle">
                                {item.category}
                              </span>
                            )}
                            {item.notes && (
                              <span className="block text-xs text-slate-500 mt-0.5">
                                {item.notes}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center font-medium tabular-nums text-slate-800">
                            {item.quantity}
                          </td>
                          <td className="py-2.5 px-3 text-right font-medium tabular-nums text-slate-700">
                            ${(item.unitPrice || 0).toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold tabular-nums text-slate-900">
                            $
                            {(
                              (item.quantity || 1) * (item.unitPrice || 0)
                            ).toFixed(2)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </PaginatedTable>
          </div>

          {/* Extras & Promotions */}
          <div className="pt-2">
            <span className="text-xs font-bold text-slate-700 block mb-1.5">
              Servicios adicionales y extras seleccionados:
            </span>
            {(order.extras || []).length === 0 ? (
              <p className="text-xs text-slate-500 italic">
                Sin servicios extras contratados.
              </p>
            ) : (
              <div className="space-y-1 text-xs">
                {order.extras.map((ext) => (
                  <div
                    key={ext.id}
                    className="flex items-center justify-between py-1 border-b border-slate-50"
                  >
                    <span className="text-slate-600">• {ext.name}</span>
                    <span className="font-semibold tabular-nums text-slate-800">
                      +${(ext.price || 0).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {pricing.promoCodeApplied && (
              <div className="mt-2 p-2 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between text-xs text-emerald-800">
                <span className="flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-emerald-600" />
                  <span>
                    Cupón promocional:{' '}
                    <strong>{pricing.promoCodeApplied}</strong>
                  </span>
                </span>
                <span className="font-bold tabular-nums">
                  -${discount.toFixed(2)}
                </span>
              </div>
            )}
          </div>
        </section>

        {/* Financial Breakdown & Payment Reconciliation (Solving Finding H-05) */}
        <div className="commerce-finances">
          {/* Reconciled Breakdown Card */}
          <section className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs space-y-3">
            <h2 className="text-sm font-bold text-ink flex items-center gap-2">
              <Receipt className="w-4 h-4 text-primary" />
              <span>Desglose Económico Conciliado</span>
            </h2>

            <div className="p-4 bg-surface-muted rounded-2xl border border-line space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal prendas:</span>
                <span className="tabular-nums">${subtotal.toFixed(2)}</span>
              </div>

              {/* Informativo: el subtotal del servidor ya viene sin estas libras. */}
              {includedWeightLb > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Peso incluido en membresía:</span>
                  <span className="tabular-nums">
                    {includedWeightLb.toFixed(2)} lb sin costo
                  </span>
                </div>
              )}

              {extrasTotal > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Servicios extra:</span>
                  <span className="tabular-nums">
                    +${extrasTotal.toFixed(2)}
                  </span>
                </div>
              )}

              <div className="flex justify-between text-slate-600">
                <span>Envío y logística a domicilio:</span>
                <span className="tabular-nums">${deliveryFee.toFixed(2)}</span>
              </div>

              {taxAmount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>
                    Impuestos
                    {pricing.taxRate !== undefined
                      ? ` (IVA ${(pricing.taxRate * 100).toLocaleString('es-EC')} %)`
                      : ''}
                    :
                  </span>
                  <span className="tabular-nums">+${taxAmount.toFixed(2)}</span>
                </div>
              )}

              {discount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Descuento aplicado:</span>
                  <span className="tabular-nums">-${discount.toFixed(2)}</span>
                </div>
              )}

              {adjustmentsTotal !== 0 && (
                <div className="flex justify-between text-slate-700">
                  <span>Ajustes aprobados:</span>
                  <span className="tabular-nums">
                    {adjustmentsTotal > 0 ? '+' : ''}$
                    {adjustmentsTotal.toFixed(2)}
                  </span>
                </div>
              )}

              <div className="detail-total-row flex justify-between font-bold text-sm text-primary pt-2 border-t border-slate-300">
                <span>Total final:</span>
                <span className="tabular-nums">${total.toFixed(2)}</span>
              </div>

              <div className="flex justify-between text-emerald-800 pt-1">
                <span>Monto pagado registrado:</span>
                <span className="tabular-nums font-semibold">
                  ${paid.toFixed(2)}
                </span>
              </div>

              <div className="flex justify-between font-bold text-xs pt-1 border-t border-slate-200">
                <span className={due > 0 ? 'text-amber-800' : 'text-slate-700'}>
                  Saldo pendiente:
                </span>
                <span
                  className={`tabular-nums ${due > 0 ? 'text-amber-800' : 'text-slate-700'}`}
                >
                  ${due.toFixed(2)}
                </span>
              </div>
            </div>
          </section>

          {/* Payment Method & Confirm Action */}
          <section className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-2xs space-y-4">
            <h2 className="text-sm font-bold text-ink flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-primary" />
              <span>Método y Estado de Pago</span>
            </h2>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div>
                  <span className="text-xs text-slate-500 block">
                    Forma de pago registrada
                  </span>
                  <span className="font-bold text-slate-800 text-sm">
                    {paymentMethodLabel(pricing.paymentMethod)}
                  </span>
                </div>
                <div>
                  <span
                    className={`px-3 py-1 text-xs font-bold rounded-full ${
                      pricing.paymentStatus === 'PAID'
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : 'bg-amber-100 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {pricing.paymentStatus === 'PAID'
                      ? 'Pagado'
                      : 'Pendiente de pago'}
                  </span>
                </div>
              </div>
            </div>

            {/* Adjustments: read-only from server (T-01) */}
            <div className="pt-2 border-t border-slate-100">
              <details
                open={
                  adjState !== 'ready' || adjustments.length === 0
                    ? true
                    : undefined
                }
              >
                <summary className="text-xs font-semibold text-slate-700 mb-2 cursor-pointer">
                  Ajustes de precio registrados
                  {adjState === 'ready' ? ` (${adjustments.length})` : ''}
                </summary>
                <p className="text-xs text-slate-500 mb-2">
                  Solo lectura. Los ajustes se gestionan en Planta.
                </p>

                {adjState === 'loading' && (
                  <p
                    role="status"
                    className="text-xs text-slate-500 flex items-center gap-1.5"
                  >
                    <LoaderCircle className="w-3.5 h-3.5 animate-spin" />
                    Cargando ajustes...
                  </p>
                )}

                {adjState === 'error' && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 space-y-2"
                  >
                    <p className="font-semibold">
                      No se pudieron cargar los ajustes.
                    </p>
                    <p className="text-xs">{adjError}</p>
                    <button
                      type="button"
                      onClick={() => void loadAdjustments()}
                      className="px-3 py-1.5 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-xl cursor-pointer"
                    >
                      Reintentar
                    </button>
                  </div>
                )}

                {!isServerUuid && (
                  <p className="text-xs text-slate-500 italic">
                    No aplica en pedidos locales o fuera del servidor.
                  </p>
                )}

                {isServerUuid &&
                  adjState === 'ready' &&
                  adjustments.length === 0 && (
                    <p className="text-xs text-slate-500 italic">
                      Sin ajustes de precio en esta solicitud.
                    </p>
                  )}

                {adjState === 'ready' && adjustments.length > 0 && (
                  <div
                    className="space-y-2 text-xs"
                    aria-label="Ajustes de precio"
                  >
                    {adjustments.map((adj) => {
                      const amount = Number(adj.amountDifference);
                      return (
                        <div
                          key={adj.id}
                          className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-2"
                        >
                          <div>
                            <span className="font-semibold text-slate-800">
                              {adj.customerMessage}
                            </span>
                            {adj.internalReason && (
                              <span className="block text-xs text-slate-500">
                                {adj.internalReason}
                              </span>
                            )}
                            <time
                              className="mt-1 block text-xs text-subtle"
                              dateTime={adj.createdAt}
                            >
                              {new Date(adj.createdAt).toLocaleString('es-EC')}
                            </time>
                          </div>
                          <div className="text-right shrink-0">
                            <span
                              className={`font-mono font-bold block ${
                                amount > 0
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {formatAmount(adj.amountDifference)}
                            </span>
                            <span className="text-xs font-semibold text-slate-500">
                              {ADJ_STATUS[adj.status] ?? adj.status}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </details>
            </div>
          </section>
        </div>
      </div>
      {paymentDialog && pricing.paymentStatus !== 'PAID' && (
        <Modal
          title="Confirmar pago"
          description={`Solicitud ${order.trackingNumber || order.id}`}
          onClose={() => {
            if (!confirmingPayment && !paymentSending.current)
              setPaymentDialog(false);
          }}
          closeDisabled={confirmingPayment}
          respectReducedMotion
          trapFocus
          footer={
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className={btnSecondary}
                disabled={confirmingPayment}
                onClick={() => setPaymentDialog(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={btnPrimary}
                disabled={confirmingPayment}
                onClick={async () => {
                  if (paymentSending.current) return;
                  paymentSending.current = true;
                  try {
                    await onConfirmPayment();
                  } finally {
                    paymentSending.current = false;
                  }
                }}
              >
                {confirmingPayment
                  ? 'Confirmando pago en servidor...'
                  : 'Confirmar pago verificado'}
              </button>
            </div>
          }
        >
          <div className="space-y-4 p-5 text-sm">
            <p>Confirma únicamente si el pago ya fue verificado.</p>
            <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4">
              <dt className="text-subtle">Método de pago</dt>
              <dd className="text-right font-medium">
                {paymentMethodLabel(pricing.paymentMethod)}
              </dd>
              <dt className="text-subtle">Saldo pendiente</dt>
              <dd className="text-right font-semibold tabular-nums">
                ${due.toFixed(2)}
              </dd>
            </dl>
          </div>
        </Modal>
      )}
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Landmark,
  RefreshCw,
  Search,
  XCircle,
} from 'lucide-react';
import { PageHeader } from '../../components/common/PageHeader';
import { MetricCard } from '../../components/common/MetricCard';
import { AnimatedPillTabs } from '../../components/ui/AnimatedPillTabs';
import { Modal } from '../../shared/ui/Modal';
import { btnDanger, btnPrimary, btnSecondary, btnSecondarySm } from '../../shared/ui/controls';
import { useApp } from '../../context/AppContext';
import { useOrderStatusRealtime } from '../../hooks/useOrderStatusRealtime';
import {
  fetchTransferProofImageUrl,
  listTransferProofs,
  reviewTransferProof,
  type BackendTransferProof,
  type TransferProofStatus,
} from '../../services/api/transferProofsApi';
import { orderDetailHref } from '../../services/operationsLinks';

type Tab = 'ALL' | TransferProofStatus;

const TABS: { id: Tab; label: string }[] = [
  { id: 'PENDING_REVIEW', label: 'Por verificar' },
  { id: 'APPROVED', label: 'Aprobados' },
  { id: 'REJECTED', label: 'Rechazados' },
  { id: 'ALL', label: 'Todos' },
];

const STATUS_BADGE: Record<TransferProofStatus, { label: string; cls: string }> = {
  PENDING_REVIEW: {
    label: 'Por verificar',
    cls: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  APPROVED: {
    label: 'Aprobado',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  REJECTED: {
    label: 'Rechazado',
    cls: 'border-rose-200 bg-rose-50 text-rose-800',
  },
};

const formatMoney = (value: string | number | undefined) =>
  `$${(Number(value) || 0).toFixed(2)}`;

const formatDate = (iso?: string | null) =>
  iso
    ? new Date(iso).toLocaleString('es-EC', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

export const TransferVerificationPage: React.FC = () => {
  const { showToast } = useApp();
  const [proofs, setProofs] = useState<BackendTransferProof[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<Tab>('PENDING_REVIEW');
  const [searchQuery, setSearchQuery] = useState('');

  const [selected, setSelected] = useState<BackendTransferProof | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loadingImage, setLoadingImage] = useState(false);
  const [imageError, setImageError] = useState('');

  const [note, setNote] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await listTransferProofs();
      setProofs(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los comprobantes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useOrderStatusRealtime(() => void load());

  useEffect(() => {
    if (!selected) {
      setImageUrl(null);
      setImageError('');
      return;
    }
    let alive = true;
    let objectUrl: string | null = null;
    setLoadingImage(true);
    setImageError('');
    setImageUrl(null);
    void fetchTransferProofImageUrl(selected.orderId, selected.id)
      .then((url) => {
        if (!alive) {
          URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setImageUrl(url);
      })
      .catch((err) => {
        if (alive) {
          setImageError(err instanceof Error ? err.message : 'No se pudo cargar el comprobante.');
        }
      })
      .finally(() => {
        if (alive) setLoadingImage(false);
      });

    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selected]);

  const counts = useMemo(
    () => ({
      PENDING_REVIEW: proofs.filter((p) => p.status === 'PENDING_REVIEW').length,
      APPROVED: proofs.filter((p) => p.status === 'APPROVED').length,
      REJECTED: proofs.filter((p) => p.status === 'REJECTED').length,
    }),
    [proofs],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return proofs.filter((p) => {
      if (activeTab !== 'ALL' && p.status !== activeTab) return false;
      if (!q) return true;
      const sol = p.order?.number ? `SOL-${p.order.number}` : p.orderId;
      const customer = p.order?.customer?.user?.name ?? '';
      const email = p.order?.customer?.user?.email ?? '';
      const ref = p.referenceNumber ?? '';
      return [sol, customer, email, ref].join(' ').toLowerCase().includes(q);
    });
  }, [proofs, activeTab, searchQuery]);

  const closeModal = () => {
    setSelected(null);
    setNote('');
    setRejectionReason('');
    setRejecting(false);
  };

  const handleReview = async (decision: 'APPROVE' | 'REJECT') => {
    if (!selected?.order) return;
    if (decision === 'REJECT' && !rejectionReason.trim()) {
      showToast({
        type: 'warning',
        title: 'Motivo requerido',
        message: 'Escribe por qué se rechaza el comprobante.',
      });
      return;
    }
    setSubmitting(true);
    try {
      await reviewTransferProof(selected.orderId, selected.id, {
        expectedVersion: selected.order.version,
        decision,
        note: note.trim() || undefined,
        rejectionReason: decision === 'REJECT' ? rejectionReason.trim() : undefined,
      });
      showToast({
        type: 'success',
        title: decision === 'APPROVE' ? 'Transferencia aprobada' : 'Comprobante rechazado',
        message:
          decision === 'APPROVE'
            ? `El pago de SOL-${selected.order.number} quedó verificado.`
            : `Se notificó al cliente para que suba un nuevo comprobante.`,
      });
      closeModal();
      await load();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'No se pudo procesar la verificación',
        message: err instanceof Error ? err.message : 'Intenta de nuevo.',
      });
      await load();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Verificación de transferencias"
        subtitle="Revisa los comprobantes adjuntados por los clientes para confirmar sus pagos o solicitar un nuevo envío."
      />

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
        <MetricCard
          title="Por verificar"
          value={counts.PENDING_REVIEW}
          subtitle="Comprobantes esperando revisión"
          variant={counts.PENDING_REVIEW > 0 ? 'warning' : 'default'}
          icon={<Landmark className="h-5 w-5 text-amber-600" />}
        />
        <MetricCard
          title="Aprobados"
          value={counts.APPROVED}
          subtitle="Pagos confirmados"
          variant="success"
          icon={<CheckCircle2 className="h-5 w-5 text-emerald-600" />}
        />
        <MetricCard
          title="Rechazados"
          value={counts.REJECTED}
          subtitle="Requieren nuevo comprobante"
          variant={counts.REJECTED > 0 ? 'urgent' : 'default'}
          icon={<XCircle className="h-5 w-5 text-rose-600" />}
        />
      </div>

      <div className="fintech-card space-y-5 p-5 sm:p-6">
        <div className="flex flex-col items-center justify-between gap-4 lg:flex-row">
          <div className="w-full overflow-x-auto pb-1 lg:w-auto lg:pb-0">
            <AnimatedPillTabs<Tab>
              layoutId="transfer-proofs-tabs"
              ariaLabel="Estados de comprobantes"
              value={activeTab}
              onChange={setActiveTab}
              items={TABS.map((t) => ({
                id: t.id,
                label: t.label,
                count: t.id === 'ALL' ? proofs.length : counts[t.id],
                alert: t.id === 'PENDING_REVIEW' && counts.PENDING_REVIEW > 0,
              }))}
            />
          </div>

          <div className="flex w-full items-center gap-2 lg:w-auto">
            <div className="relative w-full lg:w-72">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                aria-label="Buscar comprobante"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar solicitud, cliente o referencia..."
                className="w-full rounded-xl border border-slate-200/90 bg-slate-50/70 py-2.5 pl-10 pr-4 text-xs text-ink placeholder:text-slate-400 focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/15"
              />
            </div>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className={btnSecondarySm}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            {error}
          </div>
        )}

        {loading && proofs.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">Cargando comprobantes...</p>
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            No hay comprobantes para mostrar en esta vista.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200/80 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3.5">Solicitud</th>
                  <th className="px-4 py-3.5">Cliente</th>
                  <th className="px-4 py-3.5">Sede</th>
                  <th className="px-4 py-3.5">Monto</th>
                  <th className="px-4 py-3.5">Referencia</th>
                  <th className="px-4 py-3.5">Enviado</th>
                  <th className="px-4 py-3.5">Estado</th>
                  <th className="px-4 py-3.5 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((proof) => {
                  const badge = STATUS_BADGE[proof.status];
                  const sol = proof.order?.number ? `SOL-${proof.order.number}` : proof.orderId.slice(0, 8);
                  return (
                    <tr
                      key={proof.id}
                      onClick={() => setSelected(proof)}
                      className="cursor-pointer hover:bg-slate-50/70"
                    >
                      <td className="px-4 py-3.5 font-mono font-semibold text-sky-800">{sol}</td>
                      <td className="px-4 py-3.5 font-medium text-slate-900">
                        {proof.order?.customer?.user?.name ?? 'Cliente'}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        {proof.order?.facility?.name ?? '—'}
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-slate-900">
                        {formatMoney(proof.amount)}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-slate-600">
                        {proof.referenceNumber || 'Sin referencia'}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[11px] text-slate-500">
                        {formatDate(proof.createdAt)}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(proof);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100"
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
                          Revisar
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selected && (
        <Modal
          wide
          title={`Comprobante · ${selected.order?.number ? `SOL-${selected.order.number}` : selected.orderId.slice(0, 8)}`}
          description={`${selected.order?.customer?.user?.name ?? 'Cliente'} · Monto ${formatMoney(selected.amount)}`}
          onClose={closeModal}
        >
          <div className="space-y-5 p-5 text-sm">
            <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-3">
              <div>
                <p className="text-xs text-slate-500">Monto a confirmar</p>
                <p className="mt-0.5 text-base font-bold text-slate-900">{formatMoney(selected.amount)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Referencia</p>
                <p className="mt-0.5 font-mono font-semibold text-slate-800">
                  {selected.referenceNumber || 'No ingresada'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Solicitud</p>
                <Link
                  to={orderDetailHref(selected.orderId)}
                  className="mt-0.5 inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline"
                >
                  Ver pedido completo
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-950/5 p-3">
              {loadingImage ? (
                <p className="py-12 text-center text-xs text-slate-500">Cargando imagen del comprobante...</p>
              ) : imageError ? (
                <p className="py-8 text-center text-xs text-rose-600">{imageError}</p>
              ) : imageUrl ? (
                <img
                  src={imageUrl}
                  alt="Comprobante de transferencia"
                  className="mx-auto max-h-[420px] rounded-lg object-contain"
                />
              ) : null}
            </div>

            {selected.status === 'REJECTED' && selected.rejectionReason && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-rose-900">
                <p className="font-semibold">Motivo del rechazo</p>
                <p className="mt-1 text-xs">{selected.rejectionReason}</p>
              </div>
            )}

            {selected.status === 'PENDING_REVIEW' && (
              <div className="space-y-4 border-t border-slate-200 pt-4">
                {!rejecting ? (
                  <label className="block text-xs font-medium text-slate-700">
                    Nota de confirmación (opcional)
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Ej. Transferencia verificada en cuenta Pichincha"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </label>
                ) : (
                  <label className="block text-xs font-medium text-rose-800">
                    Motivo del rechazo (obligatorio)
                    <textarea
                      rows={3}
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      placeholder="Ej. El monto no coincide o la imagen es ilegible"
                      className="mt-1.5 w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-sm"
                    />
                  </label>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {!rejecting ? (
                    <>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => setRejecting(true)}
                        className={btnDanger}
                      >
                        Rechazar comprobante
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleReview('APPROVE')}
                        className={btnPrimary}
                      >
                        {submitting ? 'Confirmando...' : 'Aprobar y confirmar pago'}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => setRejecting(false)}
                        className={btnSecondary}
                      >
                        Volver
                      </button>
                      <button
                        type="button"
                        disabled={submitting || !rejectionReason.trim()}
                        onClick={() => void handleReview('REJECT')}
                        className={btnDanger}
                      >
                        {submitting ? 'Rechazando...' : 'Confirmar rechazo'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};

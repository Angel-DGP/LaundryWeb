import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Link,
  useParams,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { motion } from 'motion/react';
import {
  Sparkles,
  Receipt,
  Truck,
  Clock,
  AlertTriangle,
  LoaderCircle,
  MoreVertical,
  Copy,
  Layers,
  MessageSquare,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PageHeader } from '../../components/common/PageHeader';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PriorityBadge, SLABadge } from '../../components/common/PriorityBadge';
import { Order } from '../../types';
import {
  confirmOrderPayment,
  getOrder,
  mapBackendOrderToOrder,
  type BackendOrderDetail,
} from '../../services/api/ordersApi';
import { ApiError } from '../../services/api/apiConfig';
import { parseHandoffType } from '../../services/api/handoffsApi';
import { isPlantStage, plantHref } from '../../services/operationsLinks';
import { Tabs, TabPanel } from '../../shared/ui/Tabs';
import { orderDisplayStage } from './model/orderDisplay';
import { useDismissable } from '../../shared/ui/useDismissable';
import { focusRing } from '../../shared/ui/controls';
import { storageService } from '../../services/storage';
import { MODE_LABELS } from '../../services/BusinessService';
import { useOrderStatusRealtime } from '../../hooks/useOrderStatusRealtime';
import { operationalStage } from '../../services/fulfillment';

// Subcomponents for the modular 360° architecture
import { GlobalProgressStepper } from './components/GlobalProgressStepper';
import { OperationTab } from './components/OperationTab';
import { OrderInfoTab } from './components/OrderInfoTab';
import { LogisticsTab } from './components/LogisticsTab';
import { ActivityTab } from './components/ActivityTab';
import { OrderChatTab } from './components/OrderChatTab';
import { IncidentModal } from './components/IncidentModal';
import { adminSocketService } from '../../services/realtime/adminSocketService';
import './request-detail.css';
import { serviceQuantity } from './model/requestPresentation';
import {
  isIncidentActive,
  useServerIncidents,
} from '../../services/api/incidentsApi';

export const OrderDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  // Código o QR leído en "Recepción y retiros" (`?custodia=`) y traspaso de la columna elegida
  // (`?traspaso=`): el panel de la etapa los trae cargados. Se guardan en memoria y se quitan de
  // la URL de inmediato, para que el código no quede en el historial ni en un enlace compartido.
  const [searchParams, setSearchParams] = useSearchParams();
  const [custody, setCustody] = useState(() => ({
    code: searchParams.get('custodia') ?? '',
    type: parseHandoffType(searchParams.get('traspaso')),
  }));
  useEffect(() => {
    if (!searchParams.has('custodia') && !searchParams.has('traspaso')) return;
    setCustody({
      code: searchParams.get('custodia') ?? '',
      type: parseHandoffType(searchParams.get('traspaso')),
    });
    const next = new URLSearchParams(searchParams);
    next.delete('custodia');
    next.delete('traspaso');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);
  const { currentUser, orders, customers, facilities, drivers, showToast } =
    useApp();
  const { incidents, refresh: refreshIncidents } = useServerIncidents();
  // Las incidencias de la solicitud se consultan al servidor cada vez que se abre su detalle.
  useEffect(() => {
    void refreshIncidents();
  }, [id, refreshIncidents]);
  const navigate = useNavigate();

  // El detalle solo se muestra con datos del servidor (contrato 4). Sin respuesta no se usa la
  // copia guardada en este equipo: actuar sobre ella sería actuar sobre datos desactualizados.
  const [liveOrder, setLiveOrder] = useState<Order | null>(null);
  // Respuesta del servidor tal cual: los paneles de custodia la reciben por props en vez de volver
  // a pedir la misma solicitud (T-10).
  const [serverOrder, setServerOrder] = useState<BackendOrderDetail | null>(
    null,
  );
  const [load, setLoad] = useState<
    | { status: 'loading' }
    | { status: 'ready' }
    | { status: 'notFound' }
    | { status: 'error'; message: string }
  >({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [confirmingPayment, setConfirmingPayment] = useState(false);
  const [activeTab, setActiveTab] = useState<
    'operation' | 'order' | 'logistics' | 'activity' | 'chat'
  >(() => {
    const tabParam = searchParams.get('tab');
    if (
      tabParam === 'order' ||
      tabParam === 'logistics' ||
      tabParam === 'activity' ||
      tabParam === 'chat'
    )
      return tabParam;
    return 'operation';
  });
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const resetUnreadChat = useCallback(() => setUnreadChatCount(0), []);
  const [logisticsLeg, setLogisticsLeg] = useState<
    'pickup' | 'delivery' | null
  >(null);
  useEffect(() => setLogisticsLeg(null), [id]);

  useEffect(() => {
    const requestedTab = searchParams.get('tab');
    if (requestedTab === 'chat') {
      setActiveTab('chat');
      setUnreadChatCount(0);
      const next = new URLSearchParams(searchParams);
      next.delete('tab');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const targetOrderId = serverOrder?.id ?? id;
    if (!targetOrderId) return;
    adminSocketService.ensureConnected();
    const unsub = adminSocketService.on(
      'chat:message:new',
      (msg: { orderId?: string; senderId?: string }) => {
        if (
          msg?.orderId === targetOrderId &&
          msg.senderId !== currentUser.id &&
          activeTab !== 'chat'
        ) {
          setUnreadChatCount((n) => n + 1);
        }
      },
    );
    return unsub;
  }, [serverOrder?.id, id, currentUser.id, activeTab]);
  const [isActionsMenuOpen, setIsActionsMenuOpen] = useState(false);
  const actionsMenu = useRef<HTMLDivElement>(null);
  const actionsTrigger = useRef<HTMLButtonElement>(null);
  const closeActions = useCallback(() => setIsActionsMenuOpen(false), []);
  useDismissable(isActionsMenuOpen, closeActions, actionsMenu, actionsTrigger);

  // Modals state
  const [isIncidentModalOpen, setIsIncidentModalOpen] = useState(false);
  const [isQuarantineModalOpen, setIsQuarantineModalOpen] = useState(false);

  // La copia local solo completa datos que el servidor no envía (p. ej. nombres); no se muestra sola.
  const contextOrder = orders.find(
    (o) => o.id === id || o.trackingNumber === id,
  );
  const order = liveOrder;

  // Aviso del servidor sobre esta solicitud (el cliente la canceló o reprogramó, el chofer
  // avanzó...): se recarga sin vaciar la pantalla.
  const [liveTick, setLiveTick] = useState(0);
  const quietReload = useRef(false);
  useOrderStatusRealtime(
    () => {
      quietReload.current = true;
      setLiveTick((n) => n + 1);
    },
    { enabled: !!id, onlyOrderId: serverOrder?.id ?? id },
  );

  useEffect(() => {
    if (!id) return;
    let active = true;
    const quiet = quietReload.current;
    quietReload.current = false;
    if (!quiet) {
      setLiveOrder(null);
      setServerOrder(null);
      setLoad({ status: 'loading' });
    }
    void (async () => {
      try {
        const raw = await getOrder(id);
        if (!active) return;
        const mapped = mapBackendOrderToOrder(
          raw,
          contextOrder,
          customers,
          facilities,
          drivers,
        );
        setLiveOrder(mapped);
        setServerOrder(raw);
        setLoad({ status: 'ready' });
        const next = orders.map((o) => (o.id === mapped.id ? mapped : o));
        if (!next.some((o) => o.id === mapped.id)) next.push(mapped);
        storageService.saveOrders(next);
      } catch (e) {
        // Si falla una recarga por aviso se conserva lo que ya se veía.
        if (!active || quiet) return;
        if (e instanceof ApiError && e.status === 404)
          setLoad({ status: 'notFound' });
        else
          setLoad({
            status: 'error',
            message:
              e instanceof ApiError && e.status === 0
                ? 'No se pudo conectar con el servidor.'
                : e instanceof Error
                  ? e.message
                  : 'Error desconocido.',
          });
      }
    })();
    return () => {
      active = false;
    };
  }, [id, attempt, liveTick]);

  if (load.status === 'loading') {
    return (
      <div
        role="status"
        className="flex flex-col items-center justify-center p-16 text-slate-500"
      >
        <LoaderCircle className="w-8 h-8 animate-spin text-primary mb-3" />
        <p className="text-xs font-semibold">
          Cargando detalles de la solicitud...
        </p>
      </div>
    );
  }

  if (load.status === 'error') {
    return (
      <div
        role="alert"
        className="p-8 bg-white rounded-3xl border border-rose-200 shadow-xs max-w-lg mx-auto my-12 space-y-3"
      >
        <h2 className="text-base font-bold text-slate-900">
          No se pudo cargar la solicitud desde el servidor
        </h2>
        <p className="text-xs text-rose-800">{load.message}</p>
        <p className="text-xs text-slate-600">
          No se muestran datos guardados en este equipo, para no actuar sobre
          información desactualizada.
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="px-5 py-2.5 text-xs font-semibold text-white bg-primary hover:bg-primary-hover rounded-xl transition-colors cursor-pointer"
          >
            Reintentar
          </button>
          <button
            type="button"
            onClick={() => navigate('/operations/orders')}
            className="px-5 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
          >
            Volver a Solicitudes
          </button>
        </div>
      </div>
    );
  }

  if (load.status === 'notFound' || !order) {
    return (
      <div className="p-12 text-center bg-white rounded-3xl border border-slate-200/80 shadow-xs max-w-md mx-auto my-12">
        <h2 className="text-base font-bold text-slate-900">
          Solicitud no encontrada
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          El código {id} no corresponde a ninguna orden registrada en el
          sistema.
        </p>
        <button
          onClick={() => navigate('/operations/orders')}
          className="mt-5 px-5 py-2.5 text-xs font-semibold text-white bg-primary hover:bg-primary-hover rounded-xl transition-colors cursor-pointer"
        >
          Volver a Solicitudes
        </button>
      </div>
    );
  }

  const orderIncidents = incidents.filter((i) => i.orderId === order.id);
  const activeIncidents = orderIncidents.filter(isIncidentActive);
  const hasActiveIncidents = activeIncidents.length > 0;

  const refreshFromServer = async (updated?: BackendOrderDetail) => {
    if (!order) return;
    try {
      const raw = updated ?? (await getOrder(order.id));
      const mapped = mapBackendOrderToOrder(
        raw,
        order,
        customers,
        facilities,
        drivers,
      );
      setLiveOrder(mapped);
      setServerOrder(raw);
      const next = orders.map((o) => (o.id === mapped.id ? mapped : o));
      if (!next.some((o) => o.id === mapped.id)) next.push(mapped);
      storageService.saveOrders(next);
    } catch (e) {
      // El cambio ya lo aceptó el servidor (o no hubo cambio); solo falló volver a consultarlo.
      showToast({
        type: 'error',
        title: 'No se pudo actualizar la solicitud',
        message: `${e instanceof Error ? e.message : 'Error desconocido.'} Recarga la página para ver su estado actual.`,
      });
    }
  };

  const handleConfirmPayment = async () => {
    setConfirmingPayment(true);
    try {
      const updated = await confirmOrderPayment(
        order.id,
        order.version ?? order.workflowVersion ?? 1,
        'Pago verificado y aprobado por consola administrativa',
      );
      const mapped = mapBackendOrderToOrder(
        updated,
        order,
        customers,
        facilities,
        drivers,
      );
      setLiveOrder(mapped);
      setServerOrder(updated);
      const next = orders.map((o) => (o.id === mapped.id ? mapped : o));
      if (!next.some((o) => o.id === mapped.id)) next.push(mapped);
      storageService.saveOrders(next);
      showToast({
        type: 'success',
        title: 'Pago confirmado',
        message: `La solicitud ${order.trackingNumber || order.id} quedó registrada como pagada.`,
      });
    } catch (err) {
      // Sin servidor no se registra nada: el pago solo se confirma en el servidor.
      showToast({
        type: 'error',
        title: 'No se pudo confirmar el pago',
        message:
          err instanceof ApiError && err.status === 0
            ? 'No se pudo conectar con el servidor. No se registró ningún cambio; intenta de nuevo.'
            : err instanceof Error
              ? err.message
              : 'Intenta nuevamente.',
      });
    } finally {
      setConfirmingPayment(false);
    }
  };

  // En planta, el proceso y la retención se gestionan solo en Planta (T-07).
  const inPlant = isPlantStage(operationalStage(order));

  const handleCopyIdentifier = () => {
    navigator.clipboard.writeText(order.trackingNumber || order.id);
    showToast({
      type: 'info',
      title: 'Identificador copiado',
      message: `${order.trackingNumber || order.id} copiado al portapapeles.`,
    });
    setIsActionsMenuOpen(false);
  };

  return (
    <div className="request-detail space-y-4">
      {/* 1. Compact Request Header */}
      <div className="detail-header">
        <PageHeader
          title={`Solicitud ${order.trackingNumber || order.id}`}
          subtitle={`Creada el ${serverOrder?.createdAt ? new Date(serverOrder.createdAt).toLocaleDateString('es-EC', { timeZone: serverOrder.scheduling?.timezone, day: 'numeric', month: 'short', year: 'numeric' }) : order.createdAt} · ${serviceQuantity(order)} · ${
            MODE_LABELS[order.fulfillment?.mode ?? 'HOME_HOME']
          }`}
          breadcrumbs={[
            { label: 'Operaciones', path: '/operations/orders' },
            { label: 'Solicitudes', path: '/operations/orders' },
            { label: order.trackingNumber || order.id },
          ]}
          badge={
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 mr-1 text-xs font-semibold text-ink">
                {order.trackingNumber || order.id}
                <button
                  type="button"
                  onClick={handleCopyIdentifier}
                  aria-label="Copiar ID"
                  title="Copiar código al portapapeles"
                  className={`rounded-lg p-1.5 text-subtle hover:bg-slate-100 ${focusRing}`}
                >
                  <Copy size={14} aria-hidden />
                </button>
              </span>
              <StatusBadge status={orderDisplayStage(order)} />
              {order.priority === 'NORMAL' ? (
                <span className="text-xs text-subtle">Prioridad normal</span>
              ) : (
                <PriorityBadge priority={order.priority} showIcon />
              )}
              {order.slaDeadline ? (
                <SLABadge risk={order.slaStatus} deadline={order.slaDeadline} />
              ) : (
                <span className="text-xs text-subtle">Plazo no informado</span>
              )}
            </div>
          }
          actions={
            <div className="flex items-center gap-2">
              {/* Actions Menu Dropdown */}
              <div className="relative" ref={actionsMenu}>
                <motion.button
                  ref={actionsTrigger}
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  aria-expanded={isActionsMenuOpen}
                  aria-controls="detail-actions"
                  onClick={() => setIsActionsMenuOpen(!isActionsMenuOpen)}
                  className={`px-3.5 py-1.5 text-xs font-semibold text-ink bg-white hover:bg-slate-50 border border-slate-200/90 rounded-xl shadow-2xs transition-colors flex items-center gap-1.5 cursor-pointer ${focusRing}`}
                  title="Más opciones de la solicitud"
                >
                  <span>Acciones</span>
                  <MoreVertical
                    className="w-3.5 h-3.5 text-slate-500"
                    aria-hidden
                  />
                </motion.button>

                <>
                  {isActionsMenuOpen && (
                    <div
                      id="detail-actions"
                      role="group"
                      aria-label="Acciones de la solicitud"
                      className="absolute right-0 mt-1.5 w-56 bg-white rounded-2xl shadow-xl border border-slate-200/90 py-1.5 z-40 text-xs text-slate-700"
                    >
                      <button
                        onClick={handleCopyIdentifier}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5 text-slate-500" />
                        <span>Copiar identificador</span>
                      </button>

                      <button
                        onClick={() => {
                          setIsIncidentModalOpen(true);
                          setIsActionsMenuOpen(false);
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-rose-50 flex items-center gap-2 cursor-pointer text-rose-700 transition-colors"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Registrar incidencia</span>
                      </button>

                      {/* En planta la retención se hace en Planta (decisión P-1): aquí solo se navega. */}
                      {inPlant ? (
                        <Link
                          to={plantHref(order.id, 'proceso')}
                          onClick={() => setIsActionsMenuOpen(false)}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center gap-2 text-amber-700 transition-colors"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Retener en Planta</span>
                        </Link>
                      ) : (
                        <button
                          onClick={() => {
                            setIsQuarantineModalOpen(true);
                            setIsActionsMenuOpen(false);
                          }}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center gap-2 cursor-pointer text-amber-700 transition-colors"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Retener para revisión técnica</span>
                        </button>
                      )}
                    </div>
                  )}
                </>
              </div>
            </div>
          }
        />
      </div>

      {/* 2. Global Progress Stepper */}
      <GlobalProgressStepper
        order={order}
        requiresReschedule={serverOrder?.scheduling?.requiresReschedule}
      />

      {serverOrder?.transferProofs?.some(
        (p) => p.status === 'PENDING_REVIEW',
      ) && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white px-4 py-3 text-xs text-slate-700"
        >
          <span className="font-semibold">
            El cliente subió un comprobante de transferencia pendiente de
            verificación.
          </span>
          <Link
            to="/operations/transfers"
            className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-primary hover:bg-slate-50"
          >
            Verificar comprobante
          </Link>
        </div>
      )}

      {/* 3. Secciones de la solicitud (pestañas accesibles y fijas al desplazar) */}
      {/* Se fija bajo la barra superior (h-24, también fija): con top-0 quedaban encima de ella.
          `data-sticky-tabs` amplía el margen de desplazamiento en index.css para que el foco del
          teclado no quede tapado por la barra y las pestañas. */}
      <div
        data-sticky-tabs
        className="sticky top-24 bg-white/95 backdrop-blur-xs z-10 pt-2 pb-0 -mx-4 px-4 sm:-mx-6 sm:px-6 border-b border-slate-200/90"
      >
        <Tabs<typeof activeTab>
          label="Secciones de la solicitud"
          idPrefix="detail"
          value={activeTab}
          onChange={(nextTab) => {
            setActiveTab(nextTab);
            if (nextTab === 'chat') setUnreadChatCount(0);
          }}
          className="border-b-0"
          items={[
            { id: 'operation', label: 'Operación', icon: Sparkles },
            {
              id: 'order',
              label: 'Pedido',
              icon: Receipt,
              ...(order.pricing?.pricingModel === 'PER_WEIGHT'
                ? {}
                : {
                    badge: order.itemCount,
                    badgeLabel: `${order.itemCount} prendas`,
                  }),
            },
            { id: 'logistics', label: 'Logística', icon: Truck },
            {
              id: 'activity',
              label: 'Actividad',
              icon: Clock,
              ...(activeIncidents.length > 0
                ? {
                    badge: activeIncidents.length,
                    badgeTone: 'alert' as const,
                    badgeLabel: `${activeIncidents.length} incidencias activas`,
                  }
                : {}),
            },
            {
              id: 'chat',
              label: 'Chat',
              icon: MessageSquare,
              ...(unreadChatCount > 0
                ? {
                    badge: unreadChatCount,
                    badgeTone: 'alert' as const,
                    badgeLabel: `${unreadChatCount} mensajes nuevos`,
                  }
                : {}),
            },
          ]}
        />
      </div>

      {/* 4. Tab Content Views */}
      <TabPanel idPrefix="detail" id={activeTab}>
        {activeTab === 'operation' && (
          <OperationTab
            order={order}
            onOpenIncident={() => setIsIncidentModalOpen(true)}
            onSwitchTab={setActiveTab}
            refreshFromServer={refreshFromServer}
            hasActiveIncidents={hasActiveIncidents}
            activeIncidentsCount={activeIncidents.length}
            custodyCode={custody.code}
            custodyType={custody.type}
            serverOrder={serverOrder}
          />
        )}

        {activeTab === 'order' && (
          <OrderInfoTab
            order={order}
            onRefresh={() => void refreshFromServer()}
            confirmingPayment={confirmingPayment}
            onConfirmPayment={handleConfirmPayment}
          />
        )}

        {activeTab === 'logistics' && (
          <LogisticsTab
            order={order}
            selectedLeg={logisticsLeg}
            onSelectLeg={setLogisticsLeg}
          />
        )}

        {activeTab === 'activity' && (
          <ActivityTab
            order={order}
            orderIncidents={orderIncidents}
            timezone={serverOrder?.scheduling?.timezone}
            onOpenIncidentModal={() => setIsIncidentModalOpen(true)}
          />
        )}

        {activeTab === 'chat' && (
          <OrderChatTab
            orderId={serverOrder?.id ?? order.id}
            orderStatus={order.status}
            currentUserId={currentUser.id}
            requestLabel={order.trackingNumber}
            customerName={order.customerName}
            timezone={serverOrder?.scheduling?.timezone}
            onUnreadReset={resetUnreadChat}
          />
        )}
      </TabPanel>

      {/* 5. Modals & Drawers */}
      {/* Incident Modal */}
      {isIncidentModalOpen && (
        <IncidentModal
          order={order}
          isOpen={true}
          // En planta se registra la incidencia, pero retener se hace solo en Planta.
          allowHold={!inPlant}
          onClose={() => setIsIncidentModalOpen(false)}
          onSuccess={() => {
            void refreshFromServer();
            void refreshIncidents();
          }}
        />
      )}

      {/* Retención para revisión técnica: incidencia con retención en el servidor */}
      {isQuarantineModalOpen && !inPlant && (
        <IncidentModal
          order={order}
          isOpen={true}
          defaultHold
          onClose={() => setIsQuarantineModalOpen(false)}
          onSuccess={() => {
            void refreshFromServer();
            void refreshIncidents();
          }}
        />
      )}
    </div>
  );
};

import { validateFacilityRelocation } from '../entities/zone/model/facilityLocation.rules';
import {
  validateMembershipPlan,
  type MembershipPlan,
} from '../features/commercial/membershipPlans';
import { LocalHandoffRepository } from './LocalHandoffRepository';
import {
  BusinessService,
  ensureBusinessState,
  recordBusinessCustody,
  type BusinessState,
} from './BusinessService';
import {
  operationalStage,
  migrateOrder,
  advanceOperational,
  Handoff,
  HandoffAudit,
  Actor,
} from './fulfillment';
import { HandoffService, HandoffState } from './HandoffService';
import { eligibilityReasons } from './geo/DispatchService';
import { serviceAreaService } from './geo/ServiceAreaService';
import { commitFacility } from './zones/commitFacility';
import { readZones, ZONES_KEY, notifyZones } from './zones/zoneStorage';
import { validatePinnedFacility } from '../entities/zone/model/zone.rules';
import {
  AuditLog,
  CatalogItem,
  Customer,
  Driver,
  Facility,
  Incident,
  IncidentStatus,
  KycStatus,
  Order,
  OrderStatus,
  PointsLedgerEntry,
  Promotion,
  Reward,
  RewardRedemption,
  SystemSettings,
  User,
  UserRole,
} from '../types';

// Sin valores de negocio por defecto: el administrador configura cada parámetro.
const UNCONFIGURED_SETTINGS: SystemSettings = {
  maxOrdersPerDriver: 0,
  slaPickupMinutes: 0,
  slaDeliveryHours: 0,
  defaultFacilityId: '',
  currency: '',
  currencySymbol: '',
  timezone: '',
  locale: '',
  defaultCity: '',
  phoneCountryCode: '',
  quarantineNotifySupervisor: false,
  autoSuggestDrivers: false,
};

const STORAGE_KEYS = {
  CURRENT_USER: 'lw_current_user',
  ORDERS: 'lw_orders',
  CUSTOMERS: 'lw_customers',
  DRIVERS: 'lw_drivers',
  FACILITIES: 'lw_facilities',
  INCIDENTS: 'lw_incidents',
  CATALOG: 'lw_catalog',
  PROMOTIONS: 'lw_promotions',
  REWARDS: 'lw_rewards',
  REDEMPTIONS: 'lw_redemptions',
  POINTS_LEDGER: 'lw_points_ledger',
  AUDIT_LOGS: 'lw_audit_logs',
  SETTINGS: 'lw_settings',
  MEMBERSHIPS: 'lw_membership_plans_v1',
};

type Listener = () => void;
type WebBusinessState = BusinessState & { redemptions?: RewardRedemption[] };

class StorageService {
  private listeners: Set<Listener> = new Set();
  private workflowKey = 'lw_workflow_v2';
  public handoffService = new HandoffService({
    ...new LocalHandoffRepository(
      () => this.getWorkflow(),
      (work) => {
        const state = this.getWorkflow();
        work(state);
        localStorage.setItem(this.workflowKey, JSON.stringify(state));
        this.notify();
      },
    ),
    random: () =>
      Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join(''),
    actor: (id) => {
      const current = this.getCurrentUser();
      if (id === current.id)
        return {
          id,
          name: current.name,
          role: current.role,
          facilityId: current.facilityId,
        };
      const driver = this.getDrivers().find((d) => d.id === id);
      if (
        driver &&
        (current.role === 'ADMIN' ||
          (current.role === 'SUPERVISOR' &&
            current.facilityId === driver.facilityId))
      )
        return { id, name: driver.name, role: 'DRIVER' };
      throw new Error('Operador no autorizado.');
    },
    paid: (o) => (o as Order).pricing.paymentStatus === 'PAID',
    intakeAllowed: (o) => (o as Order).pricing.pricingModel === 'PER_WEIGHT',
    blocked: (o) =>
      this.getIncidents().some(
        (i) => i.orderId === o.id && i.status !== 'RESOLVED',
      ),
    declaredCount: (o) =>
      (o as Order).items.reduce((n, i) => n + i.quantity, 0),
    confirmed: (state, raw, h, actor) => {
      const d = state as ReturnType<StorageService['getWorkflow']>;
      const o = raw as Order;
      recordBusinessCustody(ensureBusinessState(d), o, h);
      if (h.type === 'CUSTOMER_TO_DRIVER') o.pickup.completedAt = h.usedAt;
      if (['DRIVER_TO_CUSTOMER', 'FACILITY_TO_CUSTOMER'].includes(h.type)) {
        o.delivery.completedAt = h.usedAt;
        o.delivery.recipientName = h.receipt!.recipient!;
        o.delivery.notes = h.receipt!.relationship;
      }
      o.timeline.push({
        id: 'TL-' + crypto.randomUUID(),
        status: o.status,
        label: 'Transferencia confirmada: ' + h.type,
        timestamp: h.usedAt!,
        userName: actor.name,
        userRole: actor.role,
        notes: 'Validación de custodia. ' + (h.receipt?.notes ?? ''),
      });
      if (['DRIVER_TO_FACILITY', 'DRIVER_TO_CUSTOMER'].includes(h.type)) {
        const leg =
          h.type === 'DRIVER_TO_FACILITY'
            ? o.fulfillment!.inbound
            : o.fulfillment!.outbound;
        const driver = d.drivers.find((v) => v.id === leg.driverId);
        if (driver) {
          driver.activeOrders = Math.max(0, driver.activeOrders - 1);
          driver.status = 'AVAILABLE';
        }
      }
      if (o.intakeHold && !o.intakeHold.resolvedAt) {
        d.incidents.push({
          id: 'INC-' + h.id,
          orderId: o.id,
          customerId: o.customerId,
          customerName: o.customerName,
          type: 'OTRO',
          severity: 'ALTA',
          status: 'OPEN',
          description: o.intakeHold.description,
          evidences: [],
          assignedTo: actor.name,
          reportedBy: actor.name,
          reportedRole: actor.role,
          createdAt: h.usedAt!,
          internalNotes: [],
        });
        o.incidentsCount++;
      }
      if (
        o.status === 'COMPLETED' &&
        !d.pointsLedger.some((p) => p.orderId === o.id && p.type === 'PURCHASE')
      ) {
        const earned = Math.floor(o.pricing.total * 10);
        d.pointsLedger.push({
          id: 'PTS-' + h.id,
          customerId: o.customerId,
          type: 'PURCHASE',
          points: earned,
          reason: 'Pedido completado mediante transferencia',
          orderId: o.id,
          date: h.usedAt!,
          adminUser: actor.name,
        });
        const customer = d.customers.find((c) => c.id === o.customerId);
        if (customer) customer.points += earned;
      }
    },
    resolved: (state, o, actor, reason) => {
      const d = state as ReturnType<StorageService['getWorkflow']>;
      const incident = d.incidents.find(
        (i) => i.id === 'INC-' + o.intakeHold!.handoffId,
      );
      if (incident) {
        incident.status = 'RESOLVED';
        incident.resolvedAt = o.intakeHold!.resolvedAt;
        incident.resolutionNotes = reason;
      }
    },
  });
  public businessService = new BusinessService({
    read: () => this.getWorkflow(),
    transaction: (work) => {
      const state = this.getWorkflow();
      const result = work(state);
      localStorage.setItem(this.workflowKey, JSON.stringify(state));
      this.notify();
      return result;
    },
    actor: () => this.getCurrentUser(),
    facilities: () => this.getFacilities(),
    catalog: () => this.getCatalog(),
    promotions: () => this.getPromotions(),
    zoneFor: (address, facilityId) => {
      const area = serviceAreaService.findArea(address.coordinates);
      return area?.facilityId === facilityId ? area.id : undefined;
    },
    covers: (address, facilityId) =>
      serviceAreaService.findArea(address.coordinates)?.facilityId ===
      facilityId,
    handoffs: this.handoffService,
  });
  public getWorkflow(): WebBusinessState {
    const raw = localStorage.getItem(this.workflowKey);
    if (raw) {
      const state = JSON.parse(raw);
      state.customers ??= JSON.parse(
        localStorage.getItem(STORAGE_KEYS.CUSTOMERS) ?? '[]',
      );
      state.redemptions ??= this.getRedemptions();
      return ensureBusinessState(state) as WebBusinessState;
    }
    return ensureBusinessState({
      orders: this.getOrders(),
      drivers: this.getDrivers(),
      incidents: this.getIncidents(),
      pointsLedger: this.getPointsLedger(),
      customers: this.getCustomers(),
      handoffs: [],
      handoffAudits: [],
    });
  }
  private initializeWorkflow() {
    const fac = this.getFacilities();
    fac.forEach((f) => {
      f.acceptsCustomerDropoff = false;
      f.allowsCustomerPickup ??= true;
      f.serviceAreaIds ??= serviceAreaService.areas
        .filter((a) => a.facilityId === f.id)
        .map((a) => a.id);
    });
    localStorage.setItem(STORAGE_KEYS.FACILITIES, JSON.stringify(fac));
    const state = this.getWorkflow();
    state.orders.forEach((o) => {
      const legacy = o.workflowVersion !== 2;
      migrateOrder(o);
      for (const leg of [o.fulfillment!.inbound, o.fulfillment!.outbound])
        if (leg.driverId)
          leg.driverAssignmentId ??=
            o.id + (leg === o.fulfillment!.inbound ? '-pickup' : '-delivery');
      this.handoffService.initialize(state, o, legacy);
    });
    localStorage.setItem(STORAGE_KEYS.FACILITIES, JSON.stringify(fac));
    localStorage.setItem(this.workflowKey, JSON.stringify(state));
  }
  public getHandoffs() {
    return this.getWorkflow().handoffs;
  }
  public getHandoffAudits() {
    return this.getWorkflow().handoffAudits;
  }
  private saveWorkflowField(
    field: 'orders' | 'drivers' | 'incidents' | 'pointsLedger',
    value: unknown,
  ) {
    const state = this.getWorkflow();
    Object.assign(state, { [field]: value });
    localStorage.setItem(this.workflowKey, JSON.stringify(state));
    this.notify();
  }

  // Versiones anteriores sembraban datos de ejemplo en el navegador. Al cambiar esta
  // versión se descarta todo lo persistido localmente y se parte desde cero.
  private purgeLegacyData() {
    const MARKER = 'lw_data_version';
    const CURRENT = 'clean-1';
    if (localStorage.getItem(MARKER) === CURRENT) return;
    Object.keys(localStorage)
      .filter((k) => k.startsWith('lw_') && k !== MARKER)
      .forEach((k) => localStorage.removeItem(k));
    localStorage.setItem(MARKER, CURRENT);
  }

  constructor() {
    this.purgeLegacyData();
    this.initIfEmpty();
    this.initializeWorkflow();
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((listener) => {
      try {
        listener();
      } catch (err) {
        console.error('Listener notification error:', err);
      }
    });
  }

  // Primera ejecución: todo arranca vacío. Los datos reales vendrán de la API.
  private initIfEmpty() {
    const empty: [string, unknown][] = [
      [STORAGE_KEYS.ORDERS, []],
      [STORAGE_KEYS.CUSTOMERS, []],
      [STORAGE_KEYS.DRIVERS, []],
      [STORAGE_KEYS.FACILITIES, []],
      [STORAGE_KEYS.INCIDENTS, []],
      [STORAGE_KEYS.CATALOG, []],
      [STORAGE_KEYS.PROMOTIONS, []],
      [STORAGE_KEYS.REWARDS, []],
      [STORAGE_KEYS.REDEMPTIONS, []],
      [STORAGE_KEYS.POINTS_LEDGER, []],
      [STORAGE_KEYS.AUDIT_LOGS, []],
      [STORAGE_KEYS.SETTINGS, UNCONFIGURED_SETTINGS],
    ];
    for (const [key, value] of empty)
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(value));
  }

  // --- AUTH ---
  // La sesión la establece el inicio de sesión contra la API; sin sesión no hay usuario.
  public getCurrentUser(): User {
    const raw = localStorage.getItem(STORAGE_KEYS.CURRENT_USER);
    if (!raw) throw new Error('No hay una sesión iniciada.');
    return JSON.parse(raw);
  }

  public hasSession(): boolean {
    return !!localStorage.getItem(STORAGE_KEYS.CURRENT_USER);
  }

  public setCurrentUser(user: User): void {
    localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(user));
    this.notify();
  }

  public clearSession(): void {
    localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
  }

  // --- ORDERS ---
  public getOrders(): Order[] {
    const workflow = localStorage.getItem(this.workflowKey);
    if (workflow) return JSON.parse(workflow).orders;
    const raw = localStorage.getItem(STORAGE_KEYS.ORDERS);
    return raw ? JSON.parse(raw) : [];
  }

  public getOrderById(id: string): Order | undefined {
    return this.getOrders().find((o) => o.id === id);
  }

  public saveOrders(orders: Order[]): void {
    const state = this.getWorkflow();
    state.orders = orders;
    orders.forEach((o) => {
      migrateOrder(o);
      this.handoffService.initialize(state, o);
      this.handoffService.refresh(state, o);
    });
    localStorage.setItem(this.workflowKey, JSON.stringify(state));
    this.notify();
  }

  public assignDriver(
    orderId: string,
    driverId: string,
    type: 'pickup' | 'delivery',
    notes?: string,
  ): { success: boolean; error?: string } {
    const orders = this.getOrders();
    const orderIndex = orders.findIndex((o) => o.id === orderId);
    if (orderIndex === -1)
      return { success: false, error: 'Orden no encontrada' };

    const drivers = this.getDrivers();
    const driver = drivers.find((d) => d.id === driverId);
    if (!driver) return { success: false, error: 'Chofer no encontrado' };

    const order = orders[orderIndex];
    if (type === 'pickup' && order.pickupNeedsScheduling)
      return {
        success: false,
        error: 'Confirma primero dirección y horario de recogida a domicilio.',
      };
    if (order.businessVersion === 3) {
      try {
        this.businessService.assign(
          orderId,
          driverId,
          type === 'pickup' ? 'inbound' : 'outbound',
        );
        return { success: true };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'No se pudo asignar.',
        };
      }
    }
    if (
      this.getCurrentUser().role === 'SUPERVISOR' &&
      this.getCurrentUser().facilityId !== order.facilityId
    )
      return {
        success: false,
        error: 'Esta solicitud corresponde a otra sede.',
      };
    if (
      order.fulfillment?.[type === 'pickup' ? 'inbound' : 'outbound'].method ===
      'CUSTOMER'
    )
      return { success: false, error: 'El pedido en sede no requiere chofer.' };
    const allowed =
      type === 'pickup'
        ? ['PICKUP_PENDING']
        : ['READY_FOR_DELIVERY', 'DELIVERY_SCHEDULED'];
    if (!allowed.includes(operationalStage(order)))
      return {
        success: false,
        error: 'La etapa ya fue asignada o no permite asignación.',
      };
    const targetCoordinates =
      type === 'pickup'
        ? order.customerAddress.coordinates
        : order.deliveryAddress.coordinates;
    const area = serviceAreaService.findArea(targetCoordinates);
    if (!area)
      return { success: false, error: 'Dirección fuera de cobertura.' };
    const reasons = eligibilityReasons(
      {
        id: driver.id,
        status: driver.status,
        coordinates: driver.location,
        updatedAt: driver.location.lastUpdated,
        facilityId: driver.facilityId,
        zoneId: driver.zoneId,
        activeOrders: driver.activeOrders,
        maxOrders:
          this.getWorkflow().businessPolicy.driverLimit ?? driver.maxOrders,
        rating: driver.rating,
        authorizedZoneIds: driver.authorizedZoneIds,
      },
      {
        id: order.id,
        coordinates: targetCoordinates,
        facilityId: order.facilityId,
        zoneId: area.id,
      },
      Date.now(),
      120,
      this.getWorkflow().businessPolicy.enforceDriverLimit,
    );
    if (reasons.length) return { success: false, error: reasons.join('. ') };
    const currentUser = this.getCurrentUser();
    const now =
      'Hoy ' +
      new Date().toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
      });

    if (type === 'pickup') {
      order.pickup.driverId = driver.id;
      order.pickup.driverName = driver.name;
      order.pickup.vehiclePlate = driver.vehiclePlate;
      if (notes) order.pickup.notes = notes;

      const prevStatus = operationalStage(order);
      advanceOperational(order, 'PICKUP_ASSIGNED');
      order.fulfillment!.inbound.driverId = driver.id;
      order.fulfillment!.inbound.driverAssignmentId = order.id + '-pickup';
      this.handoffService.refresh({ ...this.getWorkflow(), orders }, order);
      order.updatedAt = new Date().toISOString();

      order.timeline.push({
        id: 'TL-' + Date.now(),
        status: 'PICKUP_ASSIGNED',
        label: `Chofer asignado para recogida: ${driver.name} (${driver.vehiclePlate})`,
        timestamp: now,
        userName: currentUser.name,
        userRole: currentUser.role,
        notes: notes || 'Asignación vía módulo de despacho',
      });

      this.addAuditLog({
        userName: currentUser.name,
        userRole: currentUser.role,
        action: 'CHOFER_RECOGIDA_ASIGNADO',
        entity: 'Order',
        entityId: order.id,
        previousValue: prevStatus,
        newValue: `Asignado a ${driver.name}`,
        notes: notes || undefined,
      });
    } else {
      order.delivery.driverId = driver.id;
      order.delivery.driverName = driver.name;
      order.delivery.vehiclePlate = driver.vehiclePlate;
      if (notes) order.delivery.notes = notes;

      const prevStatus = operationalStage(order);
      advanceOperational(order, 'DELIVERY_ASSIGNED');
      order.fulfillment!.outbound.driverId = driver.id;
      order.fulfillment!.outbound.driverAssignmentId = order.id + '-delivery';
      order.updatedAt = new Date().toISOString();

      order.timeline.push({
        id: 'TL-' + Date.now(),
        status: 'DELIVERY_ASSIGNED',
        label: `Chofer asignado para entrega: ${driver.name} (${driver.vehiclePlate})`,
        timestamp: now,
        userName: currentUser.name,
        userRole: currentUser.role,
        notes: notes || 'Asignación de entrega',
      });

      this.addAuditLog({
        userName: currentUser.name,
        userRole: currentUser.role,
        action: 'CHOFER_ENTREGA_ASIGNADO',
        entity: 'Order',
        entityId: order.id,
        previousValue: prevStatus,
        newValue: `Asignado a ${driver.name}`,
        notes: notes || undefined,
      });
    }

    // Update driver active orders count
    driver.activeOrders += 1;
    this.saveDrivers(drivers);
    this.saveOrders(orders);
    return { success: true };
  }

  public updateOrderStatus(
    orderId: string,
    newStatus: OrderStatus,
    notes?: string,
    isOverride: boolean = false,
    overrideReason?: string,
  ): { success: boolean; error?: string } {
    const orders = this.getOrders();
    const orderIndex = orders.findIndex((o) => o.id === orderId);
    if (orderIndex === -1)
      return { success: false, error: 'Orden no encontrada' };

    const order = orders[orderIndex];

    if (
      order.businessVersion === 3 &&
      ['IN_PROCESS', 'QUALITY_CONTROL', 'READY', 'READY_FOR_DELIVERY'].includes(
        newStatus,
      )
    ) {
      try {
        this.businessService.process(
          orderId,
          newStatus === 'READY_FOR_DELIVERY'
            ? 'READY'
            : (newStatus as 'IN_PROCESS' | 'QUALITY_CONTROL' | 'READY'),
        );
        return { success: true };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'No se pudo avanzar.',
        };
      }
    }

    if (
      ['PICKED_UP', 'AT_FACILITY', 'DELIVERED', 'CLOSED', 'COMPLETED'].includes(
        newStatus,
      )
    )
      return {
        success: false,
        error: 'Verifica y confirma el código de transferencia.',
      };
    if (order.intakeHold && !order.intakeHold.resolvedAt)
      return {
        success: false,
        error: 'Resuelve la diferencia de prendas antes de continuar.',
      };
    if (
      newStatus === 'OUT_FOR_DELIVERY' &&
      order.fulfillment?.outbound.milestone !== 'RELEASED'
    )
      return {
        success: false,
        error: 'La sede debe confirmar la salida mediante código.',
      };
    if (
      this.getCurrentUser().role === 'SUPERVISOR' &&
      this.getCurrentUser().facilityId !== order.facilityId
    )
      return {
        success: false,
        error: 'Esta solicitud corresponde a otra sede.',
      };
    if (
      [
        'IN_PROCESS',
        'QUALITY_CONTROL',
        'READY_FOR_DELIVERY',
        'READY',
        'DELIVERY_SCHEDULED',
      ].includes(newStatus) &&
      order.fulfillment?.inbound.status !== 'COMPLETED'
    )
      return {
        success: false,
        error: 'Confirma primero la recepción física mediante código.',
      };
    if (isOverride && (!overrideReason || overrideReason.trim().length < 5))
      return {
        success: false,
        error: 'Registra el motivo del override administrativo.',
      };
    // Rule: Cannot close order if there are OPEN or IN_PROGRESS incidents
    if (newStatus === 'CLOSED' || newStatus === 'DELIVERED') {
      const incidents = this.getIncidents().filter(
        (i) =>
          i.orderId === orderId &&
          (i.status === 'OPEN' || i.status === 'IN_PROGRESS'),
      );
      if (incidents.length > 0) {
        return {
          success: false,
          error: `No se puede finalizar la orden. Existen ${incidents.length} incidencia(s) abiertas o en investigación.`,
        };
      }
    }

    // Rule: Order in quarantine cannot advance to READY_FOR_DELIVERY unless released
    if (
      operationalStage(order) === 'QUARANTINE' &&
      newStatus === 'READY_FOR_DELIVERY' &&
      !isOverride
    ) {
      return {
        success: false,
        error:
          'La orden se encuentra en INSCIDENCIA. Debe ser liberada técnicamente antes de pasar a Lista para entrega.',
      };
    }

    const transitions: Partial<Record<OrderStatus, OrderStatus[]>> = {
      CREATED: ['PICKUP_PENDING'],
      PICKUP_PENDING: ['PICKUP_ASSIGNED'],
      PICKUP_ASSIGNED: ['HEADING_TO_PICKUP'],
      HEADING_TO_PICKUP: ['ARRIVED_FOR_PICKUP'],
      ARRIVED_FOR_PICKUP: ['PICKED_UP'],
      PICKED_UP: ['HEADING_TO_FACILITY'],
      HEADING_TO_FACILITY: ['ARRIVED_AT_FACILITY'],
      AT_FACILITY: ['IN_PROCESS'],
      IN_PROCESS: ['QUALITY_CONTROL', 'QUARANTINE'],
      QUALITY_CONTROL: ['READY_FOR_DELIVERY', 'QUARANTINE'],
      READY_FOR_DELIVERY: ['DELIVERY_SCHEDULED', 'DELIVERY_ASSIGNED'],
      DELIVERY_SCHEDULED: ['DELIVERY_ASSIGNED'],
      DELIVERY_ASSIGNED: ['OUT_FOR_DELIVERY'],
      OUT_FOR_DELIVERY: ['ARRIVED_FOR_DELIVERY'],
      ARRIVED_FOR_DELIVERY: ['DELIVERED'],
      DELIVERED: ['CLOSED'],
      QUARANTINE: ['QUALITY_CONTROL'],
    };
    if (
      !isOverride &&
      !['INCIDENT', 'CANCELLED', 'QUARANTINE'].includes(newStatus) &&
      !transitions[operationalStage(order)]?.includes(newStatus)
    )
      return {
        success: false,
        error: 'Transición no permitida en esta etapa.',
      };
    if (isOverride && this.getCurrentUser().role !== 'ADMIN')
      return {
        success: false,
        error:
          'Solo un administrador puede cambiar una etapa excepcionalmente.',
      };
    const drivers = this.getDrivers();
    const deliveryPhase = [
      'DELIVERY_ASSIGNED',
      'OUT_FOR_DELIVERY',
      'ARRIVED_FOR_DELIVERY',
    ].includes(operationalStage(order));
    const assignedId = deliveryPhase
      ? order.delivery.driverId
      : order.pickup.driverId;
    const assigned = drivers.find((d) => d.id === assignedId);
    if (
      assigned &&
      ['HEADING_TO_PICKUP', 'OUT_FOR_DELIVERY', 'HEADING_TO_FACILITY'].includes(
        newStatus,
      )
    )
      assigned.status = 'ON_SERVICE';
    if (
      assigned &&
      ['AT_FACILITY', 'DELIVERED', 'CANCELLED'].includes(newStatus)
    ) {
      assigned.activeOrders = Math.max(0, assigned.activeOrders - 1);
      assigned.status = 'AVAILABLE';
    }
    this.saveDrivers(drivers);
    const prevStatus = operationalStage(order);
    const currentUser = this.getCurrentUser();
    const now =
      'Hoy ' +
      new Date().toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
      });

    order.previousStatus = prevStatus;
    advanceOperational(order, newStatus);
    order.updatedAt = new Date().toISOString();

    const labelMap: Record<OrderStatus, string> = {
      WEIGHING: 'Pesaje pendiente',
      INSPECTION: 'Inspección',
      PRICING_PENDING: 'Precio y pago pendientes',
      CUSTOMER_APPROVAL_PENDING: 'Aprobación del cliente pendiente',
      DRAFT: 'Borrador',
      PAYMENT_PENDING: 'Pago pendiente',
      CONFIRMED: 'Confirmado',
      AWAITING_INTAKE: 'Esperando recogida a domicilio',
      READY: 'Listo para retiro',
      COMPLETED: 'Completado',
      ARRIVED_AT_FACILITY: 'Esperando recepción en planta',
      CREATED: 'Solicitud creada',
      PICKUP_PENDING: 'Esperando asignación de recogida',
      PICKUP_ASSIGNED: 'Chofer asignado para recogida',
      HEADING_TO_PICKUP: 'Chofer en ruta hacia punto de recogida',
      ARRIVED_FOR_PICKUP: 'Chofer en dirección de recogida',
      HEADING_TO_FACILITY: 'Traslado a planta',
      ARRIVED_FOR_DELIVERY: 'Chofer en dirección de entrega',
      PICKED_UP: 'Prendas recogidas exitosamente',
      AT_FACILITY: 'Recepción en planta de lavado',
      IN_PROCESS: 'En procesamiento / túnel de lavado',
      QUALITY_CONTROL: 'Inspección de control de calidad',
      READY_FOR_DELIVERY: 'Lista para despacho y empaque',
      DELIVERY_SCHEDULED: 'Entrega programada con fecha/franja',
      DELIVERY_ASSIGNED: 'Chofer asignado para entrega',
      OUT_FOR_DELIVERY: 'En camino hacia la dirección del cliente',
      DELIVERED: 'Prendas entregadas en destino',
      CLOSED: 'Solicitud finalizada y cerrada',
      INCIDENT: 'Incidencia operacional activa',
      CANCELLED: 'Solicitud cancelada',
      QUARANTINE: 'Lote enviado a INSCIDENCIA para revisión',
    };

    order.timeline.push({
      id: 'TL-' + Date.now(),
      status: newStatus,
      label: labelMap[newStatus] || newStatus,
      timestamp: now,
      userName: currentUser.name,
      userRole: currentUser.role,
      notes: isOverride
        ? `[OVERRIDE ADMIN] Motivo: ${overrideReason} | Nota: ${notes || ''}`
        : notes,
      isOverride,
    });

    this.addAuditLog({
      userName: currentUser.name,
      userRole: currentUser.role,
      action: isOverride ? 'OVERRIDE_ESTADO_ORDEN' : 'ESTADO_ORDEN_ACTUALIZADO',
      entity: 'Order',
      entityId: order.id,
      previousValue: prevStatus,
      newValue: newStatus,
      notes: isOverride ? `Motivo: ${overrideReason}. ${notes || ''}` : notes,
    });

    this.saveOrders(orders);
    return { success: true };
  }

  public moveToQuarantine(
    orderId: string,
    reason: string,
    notes?: string,
  ): { success: boolean; error?: string } {
    return this.changePlantRetention(orderId, reason, notes);
  }

  public releaseFromQuarantine(
    orderId: string,
    targetStatus: OrderStatus = 'QUALITY_CONTROL',
    resolutionNotes?: string,
  ): { success: boolean; error?: string } {
    if (targetStatus !== 'QUALITY_CONTROL')
      return {
        success: false,
        error: 'La liberación requiere una revisión de calidad.',
      };
    return this.changePlantRetention(
      orderId,
      undefined,
      resolutionNotes || 'Revisión técnica completada',
    );
  }

  private changePlantRetention(
    orderId: string,
    reason?: string,
    notes?: string,
  ): { success: boolean; error?: string } {
    const state = this.getWorkflow();
    const order = state.orders.find((item) => item.id === orderId);
    if (!order) return { success: false, error: 'Orden no encontrada.' };
    const user = this.getCurrentUser();
    if (user.role === 'SUPERVISOR' && user.facilityId !== order.facilityId)
      return {
        success: false,
        error: 'Esta solicitud corresponde a otra sede.',
      };
    const previous = operationalStage(order);
    const releasing = reason === undefined;
    if (
      releasing
        ? previous !== 'QUARANTINE'
        : !['IN_PROCESS', 'QUALITY_CONTROL'].includes(previous)
    )
      return {
        success: false,
        error: 'La etapa actual no permite esta operación de planta.',
      };
    if ((releasing ? (notes ?? '') : (reason ?? '')).trim().length < 5)
      return {
        success: false,
        error: 'Registra un motivo de al menos cinco caracteres.',
      };
    if (order.intakeHold && !order.intakeHold.resolvedAt)
      return {
        success: false,
        error: 'Resuelve primero la diferencia de prendas.',
      };
    const now = new Date().toISOString();
    const target = releasing ? 'QUALITY_CONTROL' : 'QUARANTINE';
    order.previousStatus = previous;
    order.quarantineReason = releasing ? undefined : reason!.trim();
    order.quarantineNotes = releasing ? undefined : notes?.trim();
    order.quarantineDate = releasing ? undefined : now;
    advanceOperational(order, target);
    const label = releasing
      ? 'Retención resuelta; enviado a control de calidad'
      : 'Pedido retenido para revisión';
    order.timeline.push({
      id: crypto.randomUUID(),
      status: target,
      label,
      timestamp: now,
      userName: user.name,
      userRole: user.role,
      notes: [reason?.trim(), notes?.trim()].filter(Boolean).join(' · '),
    });
    state.businessAudits.push({
      id: crypto.randomUUID(),
      orderId,
      actorId: user.id,
      actorRole: user.role,
      action: label,
      reason: [reason?.trim(), notes?.trim()].filter(Boolean).join(' · '),
      at: now,
    });
    this.handoffService.refresh(state, order);
    try {
      localStorage.setItem(this.workflowKey, JSON.stringify(state));
    } catch {
      return {
        success: false,
        error: 'No se pudo guardar la operación. Intenta de nuevo.',
      };
    }
    this.notify();
    return { success: true };
  }

  public scheduleDelivery(
    orderId: string,
    targetDate: string,
    timeSlot: string,
    recipientName: string,
    recipientPhone: string,
    notes?: string,
    driverId?: string,
  ): { success: boolean; error?: string } {
    const orders = this.getOrders();
    const order = orders.find((o) => o.id === orderId);
    if (!order) return { success: false, error: 'Orden no encontrada' };

    order.delivery.targetDate = targetDate;
    order.delivery.timeSlot = timeSlot;
    order.delivery.recipientName = recipientName;
    order.delivery.recipientPhone = recipientPhone;
    if (notes) order.delivery.notes = notes;
    order.delivery.scheduledAt =
      'Hoy ' +
      new Date().toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
      });

    if (driverId) {
      const drivers = this.getDrivers();
      const driver = drivers.find((d) => d.id === driverId);
      if (driver) {
        order.delivery.driverId = driver.id;
        order.delivery.driverName = driver.name;
        order.delivery.vehiclePlate = driver.vehiclePlate;
        return this.updateOrderStatus(
          orderId,
          'DELIVERY_ASSIGNED',
          `Programado y asignado a ${driver.name}`,
        );
      }
    }

    return this.updateOrderStatus(
      orderId,
      'DELIVERY_SCHEDULED',
      `Entrega programada para ${targetDate} (${timeSlot})`,
    );
  }

  // --- INCIDENTS ---
  public getIncidents(): Incident[] {
    const workflow = localStorage.getItem(this.workflowKey);
    if (workflow) return JSON.parse(workflow).incidents;
    const raw = localStorage.getItem(STORAGE_KEYS.INCIDENTS);
    return raw ? JSON.parse(raw) : [];
  }

  public getIncidentById(id: string): Incident | undefined {
    return this.getIncidents().find((i) => i.id === id);
  }

  public saveIncidents(incidents: Incident[]): void {
    this.saveWorkflowField('incidents', incidents);
  }

  public createIncident(
    incidentData: Omit<
      Incident,
      'id' | 'createdAt' | 'status' | 'internalNotes'
    >,
  ): Incident {
    const incidents = this.getIncidents();
    const currentUser = this.getCurrentUser();
    const newId = 'INC-0' + (188 + incidents.length);

    const newIncident: Incident = {
      ...incidentData,
      id: newId,
      status: 'OPEN',
      createdAt:
        'Hoy ' +
        new Date().toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      internalNotes: [],
    };

    incidents.unshift(newIncident);
    this.saveIncidents(incidents);

    // Update order incident count and add timeline entry
    const orders = this.getOrders();
    const order = orders.find((o) => o.id === incidentData.orderId);
    if (order) {
      order.incidentsCount += 1;
      order.timeline.push({
        id: 'TL-' + Date.now(),
        status: operationalStage(order),
        label: `Incidencia registrada (${newId}): ${incidentData.type}`,
        timestamp:
          'Hoy ' +
          new Date().toLocaleTimeString('es-ES', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        userName: currentUser.name,
        userRole: currentUser.role,
        notes: incidentData.description,
      });
      this.saveOrders(orders);
    }

    this.addAuditLog({
      userName: currentUser.name,
      userRole: currentUser.role,
      action: 'INCIDENCIA_REGISTRADA',
      entity: 'Incident',
      entityId: newId,
      newValue: incidentData.severity + ' - ' + incidentData.type,
      notes: `Orden ${incidentData.orderId}: ${incidentData.description}`,
    });

    return newIncident;
  }

  public updateIncidentStatus(
    incidentId: string,
    status: IncidentStatus,
    resolutionNotes?: string,
  ): { success: boolean } {
    const incidents = this.getIncidents();
    const inc = incidents.find((i) => i.id === incidentId);
    if (!inc) return { success: false };

    const order = this.getOrderById(inc.orderId);
    if (
      status === 'RESOLVED' &&
      order?.intakeHold?.handoffId &&
      incidentId === 'INC-' + order.intakeHold.handoffId
    ) {
      try {
        this.handoffService.resolve(
          order.id,
          this.getCurrentUser().id,
          resolutionNotes ?? '',
        );
        return { success: true };
      } catch {
        return { success: false };
      }
    }
    const prev = inc.status;
    inc.status = status;
    const currentUser = this.getCurrentUser();

    if (status === 'RESOLVED') {
      inc.resolvedAt =
        'Hoy ' +
        new Date().toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit',
        });
      inc.resolutionNotes = resolutionNotes;
    }

    this.saveIncidents(incidents);

    this.addAuditLog({
      userName: currentUser.name,
      userRole: currentUser.role,
      action: 'INCIDENCIA_ESTADO_CAMBIADO',
      entity: 'Incident',
      entityId: incidentId,
      previousValue: prev,
      newValue: status,
      notes: resolutionNotes || undefined,
    });

    return { success: true };
  }

  public addIncidentNote(incidentId: string, text: string): void {
    const incidents = this.getIncidents();
    const inc = incidents.find((i) => i.id === incidentId);
    if (!inc) return;

    const currentUser = this.getCurrentUser();
    inc.internalNotes.push({
      id: 'NOT-' + Date.now(),
      author: currentUser.name,
      text,
      createdAt:
        'Hoy ' +
        new Date().toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit',
        }),
    });

    this.saveIncidents(incidents);
  }

  // --- CUSTOMERS & KYC ---
  public getCustomers(): Customer[] {
    const workflow = localStorage.getItem(this.workflowKey);
    if (workflow) {
      const customers = JSON.parse(workflow).customers;
      if (Array.isArray(customers)) return customers;
    }
    const raw = localStorage.getItem(STORAGE_KEYS.CUSTOMERS);
    return raw ? JSON.parse(raw) : [];
  }

  public getCustomerById(id: string): Customer | undefined {
    return this.getCustomers().find((c) => c.id === id);
  }
  public getOperationalOrders() {
    const u = this.getCurrentUser();
    return this.getOrders().filter(
      (o) => u.role === 'ADMIN' || o.facilityId === u.facilityId,
    );
  }
  public getOperationalDrivers() {
    const u = this.getCurrentUser();
    return this.getDrivers().filter(
      (d) => u.role === 'ADMIN' || d.facilityId === u.facilityId,
    );
  }
  public getOperationalFacilities() {
    const u = this.getCurrentUser();
    return this.getFacilities().filter(
      (f) => u.role === 'ADMIN' || f.id === u.facilityId,
    );
  }
  public getOperationalIncidents() {
    const ids = new Set(this.getOperationalOrders().map((o) => o.id));
    return this.getIncidents().filter((i) => ids.has(i.orderId));
  }
  public getOperationalCustomers(): Customer[] {
    if (this.getCurrentUser().role === 'ADMIN') return this.getCustomers();
    return this.getCustomers()
      .filter((c) =>
        this.getOperationalOrders().some((o) => o.customerId === c.id),
      )
      .map((c) => ({
        ...c,
        documentNumber: '',
        kycDocumentUrl: undefined,
        kycSelfieUrl: undefined,
        kycRejectionReason: undefined,
        kycReviewedBy: undefined,
        notes: undefined,
      }));
  }

  public getOperationalPointsLedger(): PointsLedgerEntry[] {
    if (this.getCurrentUser().role === 'ADMIN') return this.getPointsLedger();
    const ids = new Set(this.getOperationalCustomers().map((c) => c.id));
    return this.getPointsLedger().filter((entry) => ids.has(entry.customerId));
  }
  public getOperationalRedemptions(): RewardRedemption[] {
    return this.getCurrentUser().role === 'ADMIN' ? this.getRedemptions() : [];
  }
  public getOperationalAuditLogs(): AuditLog[] {
    if (this.getCurrentUser().role === 'ADMIN') return this.getAuditLogs();
    const orders = new Set(this.getOperationalOrders().map((o) => o.id));
    const handoffs = new Set(
      this.getHandoffs()
        .filter((h) => orders.has(h.orderId))
        .map((h) => h.id),
    );
    return this.getAuditLogs()
      .filter(
        (log) =>
          (log.entity === 'Order' && orders.has(log.entityId)) ||
          (log.entity === 'Handoff' && handoffs.has(log.entityId)),
      )
      .map((log) => ({
        ...log,
        notes: undefined,
        previousValue: undefined,
        newValue: undefined,
      }));
  }

  public saveCustomers(customers: Customer[]): void {
    const state = this.getWorkflow();
    state.customers = customers;
    localStorage.setItem(this.workflowKey, JSON.stringify(state));
    this.notify();
  }

  public updateCustomerKyc(
    customerId: string,
    status: KycStatus,
    rejectionReason?: string,
  ): { success: boolean; error?: string } {
    const currentUser = this.getCurrentUser();
    if (currentUser.role !== 'ADMIN') {
      return {
        success: false,
        error: 'Solo los Administradores pueden aprobar o rechazar KYC',
      };
    }

    if (
      status === 'REJECTED' &&
      (!rejectionReason || !rejectionReason.trim())
    ) {
      return {
        success: false,
        error:
          'Debe ingresar un motivo obligatorio para rechazar la validación KYC',
      };
    }

    const customers = this.getCustomers();
    const customer = customers.find((c) => c.id === customerId);
    if (!customer) return { success: false, error: 'Cliente no encontrado' };

    const prevStatus = customer.kycStatus;
    customer.kycStatus = status;
    customer.kycReviewedAt =
      'Hoy ' +
      new Date().toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
      });
    customer.kycReviewedBy = currentUser.name;
    if (status === 'REJECTED') {
      customer.kycRejectionReason = rejectionReason;
    } else {
      customer.kycRejectionReason = undefined;
    }

    this.saveCustomers(customers);

    this.addAuditLog({
      userName: currentUser.name,
      userRole: currentUser.role,
      action: status === 'APPROVED' ? 'KYC_APROBADO' : 'KYC_RECHAZADO',
      entity: 'Customer',
      entityId: customer.id,
      previousValue: prevStatus,
      newValue: status,
      notes:
        rejectionReason ||
        `Validación completa de identidad para ${customer.fullName}`,
    });

    return { success: true };
  }

  public adjustCustomerPoints(
    customerId: string,
    pointsDelta: number,
    reason: string,
  ): { success: boolean; error?: string } {
    const currentUser = this.getCurrentUser();
    if (currentUser.role !== 'ADMIN') {
      return {
        success: false,
        error:
          'Solo Administradores pueden realizar ajustes manuales de puntos',
      };
    }
    if (!reason || !reason.trim()) {
      return {
        success: false,
        error: 'El motivo del ajuste administrativo de puntos es obligatorio',
      };
    }

    const customers = this.getCustomers();
    const customer = customers.find((c) => c.id === customerId);
    if (!customer) return { success: false, error: 'Cliente no encontrado' };

    const prevPoints = customer.points;
    customer.points = Math.max(0, customer.points + pointsDelta);
    this.saveCustomers(customers);

    // Ledger entry
    const ledger = this.getPointsLedger();
    ledger.unshift({
      id: 'LED-' + Date.now(),
      customerId: customer.id,
      points: pointsDelta,
      type: 'ADMIN_ADJUSTMENT',
      reason,
      date:
        'Hoy ' +
        new Date().toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      adminUser: currentUser.name,
    });
    localStorage.setItem(STORAGE_KEYS.POINTS_LEDGER, JSON.stringify(ledger));

    this.addAuditLog({
      userName: currentUser.name,
      userRole: currentUser.role,
      action: 'AJUSTE_PUNTOS_ADMIN',
      entity: 'Customer',
      entityId: customer.id,
      previousValue: `${prevPoints} pts`,
      newValue: `${customer.points} pts (${pointsDelta > 0 ? '+' : ''}${pointsDelta})`,
      notes: reason,
    });

    this.notify();
    return { success: true };
  }

  public getPointsLedger(): PointsLedgerEntry[] {
    const workflow = localStorage.getItem(this.workflowKey);
    if (workflow) return JSON.parse(workflow).pointsLedger;
    const raw = localStorage.getItem(STORAGE_KEYS.POINTS_LEDGER);
    return raw ? JSON.parse(raw) : [];
  }

  // --- DRIVERS ---
  public getDrivers(): Driver[] {
    const workflow = localStorage.getItem(this.workflowKey);
    if (workflow) return JSON.parse(workflow).drivers;
    const raw = localStorage.getItem(STORAGE_KEYS.DRIVERS);
    return raw ? JSON.parse(raw) : [];
  }

  public getDriverById(id: string): Driver | undefined {
    return this.getDrivers().find((d) => d.id === id);
  }

  public saveDrivers(drivers: Driver[]): void {
    this.saveWorkflowField('drivers', drivers);
  }

  public createDriver(
    driverData: Omit<
      Driver,
      'id' | 'activeOrders' | 'rating' | 'completedTripsToday'
    >,
  ): Driver {
    if (this.getCurrentUser().role !== 'ADMIN')
      throw new Error('Solo el administrador puede crear choferes.');
    const drivers = this.getDrivers();
    const facility = this.getFacilities().find(
      (f) => f.id === driverData.facilityId && f.status === 'ACTIVE',
    );
    if (!facility) throw Error('Selecciona una sede activa.');
    if (
      !driverData.name.trim() ||
      !driverData.phone.trim() ||
      !driverData.vehiclePlate.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(driverData.email.trim())
    )
      throw Error('Completa nombre, teléfono, correo válido y placa.');
    if (
      drivers.some(
        (d) => d.email.toLowerCase() === driverData.email.trim().toLowerCase(),
      )
    )
      throw Error('Ya existe un chofer con este correo.');
    if (!Number.isFinite(driverData.maxOrders) || driverData.maxOrders < 1)
      throw Error('La capacidad debe ser mayor a cero.');
    const newId = 'DRV-' + crypto.randomUUID();
    const newDriver: Driver = {
      ...driverData,
      name: driverData.name.trim(),
      email: driverData.email.trim().toLowerCase(),
      facilityName: facility.name,
      location: {
        ...facility.coordinates,
        address: facility.address,
        lastUpdated: new Date().toISOString(),
        simulated: true,
      },
      id: newId,
      activeOrders: 0,
      rating: 0,
      completedTripsToday: 0,
    };
    drivers.push(newDriver);
    this.saveDrivers(drivers);

    const currentUser = this.getCurrentUser();
    this.addAuditLog({
      userName: currentUser.name,
      userRole: currentUser.role,
      action: 'CHOFER_CREADO',
      entity: 'Driver',
      entityId: newId,
      newValue: newDriver.name,
      notes: `Vehículo: ${newDriver.vehicleType} - Placa: ${newDriver.vehiclePlate}`,
    });

    return newDriver;
  }

  public updateDriver(driver: Driver): void {
    if (this.getCurrentUser().role !== 'ADMIN')
      throw Error('Solo el Administrador configura choferes.');
    const drivers = this.getDrivers();
    const idx = drivers.findIndex((d) => d.id === driver.id);
    if (idx !== -1) {
      drivers[idx] = driver;
      this.saveDrivers(drivers);
    }
  }

  // --- FACILITIES ---
  public getFacilities(): Facility[] {
    const raw = localStorage.getItem(STORAGE_KEYS.FACILITIES);
    return raw ? JSON.parse(raw) : [];
  }

  public saveFacilities(facilities: Facility[]): void {
    localStorage.setItem(STORAGE_KEYS.FACILITIES, JSON.stringify(facilities));
    this.notify();
  }

  public createFacility(
    facData: Omit<
      Facility,
      'id' | 'activeOrders' | 'assignedDriversCount' | 'currentLoadKgDay'
    >,
  ): Facility {
    this.validateFacility(facData);
    if (!facData.zoneId)
      throw Error('Selecciona una zona y ubica el pin de la sede.');
    const facilities = this.getFacilities();
    const newId = 'FAC-0' + (facilities.length + 1);
    const newFacility: Facility = {
      ...facData,
      id: newId,
      activeOrders: 0,
      assignedDriversCount: 0,
      currentLoadKgDay: 0,
    };
    facilities.push(newFacility);
    commitFacility(facilities, newFacility, STORAGE_KEYS.FACILITIES);
    this.notify();
    return newFacility;
  }

  public updateFacility(facility: Facility): void {
    this.validateFacility(facility);
    const facilities = this.getFacilities();
    const idx = facilities.findIndex((f) => f.id === facility.id);
    if (idx !== -1) {
      validateFacilityRelocation(
        facilities[idx],
        facility,
        readZones(),
        this.getWorkflow().orders,
      );
      facilities[idx] = facility;
      if (facility.zoneId) {
        commitFacility(facilities, facility, STORAGE_KEYS.FACILITIES);
        this.notify();
      } else this.saveFacilities(facilities);
    }
  }

  private validateFacility(facility: Partial<Facility>): void {
    if (this.getCurrentUser().role !== 'ADMIN')
      throw Error('Solo el Administrador puede configurar sedes.');
    validatePinnedFacility(facility, readZones());
    const c = facility.coordinates,
      schedule = facility.operatingSchedule;
    if (
      !facility.name?.trim() ||
      !facility.code?.trim() ||
      !c ||
      !Number.isFinite(c.lat) ||
      !Number.isFinite(c.lng) ||
      Math.abs(c.lat) > 90 ||
      Math.abs(c.lng) > 180 ||
      !(facility.capacityMaxKgDay! > 0)
    )
      throw Error('Revisa nombre, código, coordenadas y capacidad.');
    if (
      schedule &&
      (!schedule.days.length ||
        schedule.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6) ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.open) ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.close) ||
        schedule.open >= schedule.close)
    )
      throw Error('Revisa los días y horarios de operación.');
  }
  // --- CATALOG ---
  public getCatalog(): CatalogItem[] {
    const raw = localStorage.getItem(STORAGE_KEYS.CATALOG);
    return raw ? JSON.parse(raw) : [];
  }

  public saveCatalog(items: CatalogItem[]): void {
    localStorage.setItem(STORAGE_KEYS.CATALOG, JSON.stringify(items));
    this.notify();
  }

  public createCatalogItem(itemData: Omit<CatalogItem, 'id'>): CatalogItem {
    this.validateCatalogItem(itemData);
    const catalog = this.getCatalog();
    const newId = 'CAT-' + (catalog.length + 1).toString().padStart(2, '0');
    const newItem: CatalogItem = { ...itemData, id: newId };
    catalog.push(newItem);
    this.saveCatalog(catalog);
    return newItem;
  }

  public updateCatalogItem(item: CatalogItem): void {
    this.validateCatalogItem(item);
    const catalog = this.getCatalog();
    const idx = catalog.findIndex((i) => i.id === item.id);
    if (idx !== -1) {
      catalog[idx] = item;
      this.saveCatalog(catalog);
    }
  }

  // --- PROMOTIONS ---
  private validateCatalogItem(item: Omit<CatalogItem, 'id'>) {
    if (this.getCurrentUser().role !== 'ADMIN')
      throw new Error('Solo el administrador modifica el catálogo.');
    if (
      !item.name.trim() ||
      !Number.isFinite(item.price) ||
      item.price < 0 ||
      (item.pricingModel === 'PER_WEIGHT' &&
        (!item.weightUnit || !(item.pricePerWeightUnit! > 0))) ||
      item.estimatedHours < 0 ||
      item.maxHours < item.minHours
    )
      throw new Error(
        'Revisa nombre, tarifa, unidad y tiempo de procesamiento.',
      );
  }
  public getPromotions(): Promotion[] {
    const raw = localStorage.getItem(STORAGE_KEYS.PROMOTIONS);
    return raw ? JSON.parse(raw) : [];
  }

  public savePromotions(promotions: Promotion[]): void {
    localStorage.setItem(STORAGE_KEYS.PROMOTIONS, JSON.stringify(promotions));
    this.notify();
  }

  // --- REWARDS & REDEMPTIONS ---
  public getRewards(): Reward[] {
    const raw = localStorage.getItem(STORAGE_KEYS.REWARDS);
    return raw ? JSON.parse(raw) : [];
  }

  public saveRewards(rewards: Reward[]): void {
    localStorage.setItem(STORAGE_KEYS.REWARDS, JSON.stringify(rewards));
    this.notify();
  }

  public createReward(data: Omit<Reward, 'id'>): Reward {
    if (this.getCurrentUser().role !== 'ADMIN')
      throw Error('Solo el Administrador configura recompensas.');
    const rewards = this.getRewards();
    const newId = 'REW-0' + (rewards.length + 1);
    const newReward: Reward = { ...data, id: newId };
    rewards.push(newReward);
    this.saveRewards(rewards);
    return newReward;
  }

  public getRedemptions(): RewardRedemption[] {
    const workflow = localStorage.getItem(this.workflowKey);
    const saved = workflow ? JSON.parse(workflow).redemptions : undefined;
    if (Array.isArray(saved)) return saved;
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.REDEMPTIONS) ?? '[]');
  }

  public updateRedemptionStatus(
    redemptionId: string,
    status: RewardRedemption['status'],
    notes?: string,
  ): { success: boolean } {
    const user = this.getCurrentUser();
    if (user.role !== 'ADMIN')
      throw Error('Solo el administrador revisa canjes.');
    if (!notes?.trim())
      throw Error('Escribe el motivo de la revisión o entrega.');
    const state = this.getWorkflow();
    state.redemptions ??= this.getRedemptions();
    const red = state.redemptions.find((r) => r.id === redemptionId);
    if (!red) return { success: false };
    if (red.status === status) return { success: true };
    if (!(
      (red.status === 'PENDING' &&
        (status === 'APPROVED' || status === 'REJECTED')) ||
      (red.status === 'APPROVED' && status === 'DELIVERED')
    ))
      throw Error(
        'Transición de canje no permitida; la entrega requiere aprobación.',
      );
    const at = new Date().toISOString();
    if (red.pointsReserved && status === 'APPROVED') {
      const customer = state.customers.find((c) => c.id === red.customerId);
      if (!customer || customer.points < red.pointsSpent)
        throw Error('Saldo de puntos insuficiente para aprobar.');
      customer.points -= red.pointsSpent;
      state.pointsLedger.push({
        id: red.id,
        customerId: red.customerId,
        points: -red.pointsSpent,
        type: 'REDEMPTION',
        reason: notes.trim(),
        date: at,
        adminUser: user.name,
      });
    }
    red.pointsReserved = false;
    red.status = status;
    red.reviewedBy = user.name;
    red.reviewedAt = at;
    red.notes = notes.trim();
    state.businessAudits.push({
      id: crypto.randomUUID(),
      actorId: user.id,
      actorRole: user.role,
      action: 'REWARD_' + status,
      reason: red.id + ': ' + notes.trim(),
      at,
    });
    // Review, balance, ledger and audit share one durable write. Legacy debits remain untouched.
    localStorage.setItem(this.workflowKey, JSON.stringify(state));
    this.notify();
    return { success: true };
  }

  public getMembershipPlans(): MembershipPlan[] {
    const plans: MembershipPlan[] = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.MEMBERSHIPS) ?? '[]',
    );
    return plans;
  }

  public saveMembershipPlan(plan: MembershipPlan): void {
    if (this.getCurrentUser().role !== 'ADMIN')
      throw Error('Solo el administrador configura membresías.');
    const plans = this.getMembershipPlans();
    validateMembershipPlan(plan, plans);
    const existing = plans.find((item) => item.id === plan.id);
    const saved = {
      ...plan,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(
      STORAGE_KEYS.MEMBERSHIPS,
      JSON.stringify(
        existing
          ? plans.map((item) => (item.id === plan.id ? saved : item))
          : [...plans, saved],
      ),
    );
    this.notify();
  }

  // --- SETTINGS ---
  public getSettings(): SystemSettings {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    return raw ? JSON.parse(raw) : UNCONFIGURED_SETTINGS;
  }

  public updateSettings(settings: SystemSettings): void {
    if (this.getCurrentUser().role !== 'ADMIN')
      throw new Error('Solo el administrador configura el sistema.');
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    this.notify();
  }

  // --- AUDIT LOGS ---
  public getAuditLogs(): AuditLog[] {
    const raw = localStorage.getItem(STORAGE_KEYS.AUDIT_LOGS);
    const saved: AuditLog[] = raw ? JSON.parse(raw) : [];
    const state = this.getWorkflow();
    return [
      ...state.businessAudits.map((a) => ({
        id: a.id,
        timestamp: a.at,
        userName: a.actorId,
        userRole: a.actorRole as Actor['role'],
        action: a.action,
        entity: 'Order',
        entityId: a.orderId ?? 'POLICY',
        notes: a.reason,
      })),
      ...state.handoffAudits.map((a) => ({
        id: a.id,
        timestamp: a.at,
        userName: a.actorId,
        userRole: a.actorRole,
        action: a.action,
        entity: 'Handoff',
        entityId: a.handoffId,
        notes: a.reason,
      })),
      ...saved,
    ];
  }

  public addAuditLog(entry: Omit<AuditLog, 'id' | 'timestamp'>): void {
    const logs: AuditLog[] = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.AUDIT_LOGS) ?? '[]',
    );
    const newLog: AuditLog = {
      ...entry,
      id: 'AUD-' + Date.now(),
      timestamp:
        'Hoy ' +
        new Date().toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit',
        }),
    };
    logs.unshift(newLog);
    localStorage.setItem(
      STORAGE_KEYS.AUDIT_LOGS,
      JSON.stringify(logs.slice(0, 100)),
    );
    this.notify();
  }
}

export const storageService = new StorageService();

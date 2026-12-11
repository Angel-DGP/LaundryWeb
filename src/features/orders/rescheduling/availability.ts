import type { BackendOrderDetail } from "../../../services/api/ordersApi";
import type { Slot } from "../../../services/api/slotsApi";

export type ScheduleLeg = "INBOUND" | "OUTBOUND";
// El rango consultado y los criterios temporales son los del flujo existente.
export const AVAILABILITY_DAYS = 28;
export const remaining = (slot: Slot) =>
  Math.max(0, slot.capacity - slot.reservedCount);
export const dateOf = (slot: { date: string }) => slot.date.slice(0, 10);

export function operationalTime(
  timezone: string,
  cutoffMinutes = 0,
  now = Date.now(),
) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: timezone,
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(now + cutoffMinutes * 60_000));
}

export function eligibleSlots(
  rows: Slot[],
  earliest: string,
  pickupEnd: string,
  leg: ScheduleLeg,
) {
  return rows
    .filter(
      (s) =>
        s.active &&
        `${dateOf(s)} ${s.startTime}` >= earliest &&
        (leg === "INBOUND" || `${dateOf(s)} ${s.startTime}` >= pickupEnd),
    )
    .sort((a, b) =>
      `${dateOf(a)} ${a.startTime} ${a.endTime} ${a.id}`.localeCompare(
        `${dateOf(b)} ${b.startTime} ${b.endTime} ${b.id}`,
      ),
    );
}

// Una fecha de agenda es un día civil: UTC se usa solo para presentarla sin desplazarla.
export function scheduleDate(
  date: string,
  options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  },
) {
  return new Intl.DateTimeFormat("es-EC", {
    ...options,
    timeZone: "UTC",
  }).format(new Date(`${date.slice(0, 10)}T12:00:00Z`));
}

export function previousSlot(order: BackendOrderDetail, leg: ScheduleLeg) {
  return order.legs?.find((l) => l.kind === leg)?.slot;
}

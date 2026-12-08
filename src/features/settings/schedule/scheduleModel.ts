import { addDays, type Slot } from '../../../services/api/slotsApi';

export type Availability = 'available' | 'partial' | 'full' | 'inactive';
export const availabilityLabels: Record<Availability, string> = {
  available: 'Disponible',
  partial: 'Ocupación parcial',
  full: 'Completa',
  inactive: 'Inactiva',
};
export const availabilityTone: Record<Availability, string> = {
  available: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  partial: 'border-amber-200 bg-amber-50 text-amber-900',
  full: 'border-rose-200 bg-rose-50 text-rose-900',
  inactive: 'border-slate-200 bg-slate-100 text-slate-600',
};
export const availableSeats = (slot: Slot) =>
  slot.active ? Math.max(slot.capacity - slot.reservedCount, 0) : 0;
export const occupancy = (slot: Slot) =>
  slot.capacity > 0
    ? Math.min(100, Math.round((slot.reservedCount / slot.capacity) * 100))
    : 0;
export function availability(slot: Slot): Availability {
  if (!slot.active) return 'inactive';
  if (slot.reservedCount >= slot.capacity) return 'full';
  return slot.reservedCount > 0 ? 'partial' : 'available';
}
export function summarizeSlots(slots: Slot[]) {
  // Misma semántica que el resumen original: capacidad y reservas de franjas activas.
  const active = slots.filter((s) => s.active);
  const capacity = active.reduce((n, s) => n + s.capacity, 0);
  const reserved = active.reduce((n, s) => n + s.reservedCount, 0);
  return {
    count: slots.length,
    capacity,
    reserved,
    available: Math.max(capacity - reserved, 0),
  };
}
export function startOfWeek(date: string) {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -(weekday === 0 ? 6 : weekday - 1));
}
export const weekDates = (date: string) =>
  Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(date), i));
export const longDate = (date: string) =>
  new Intl.DateTimeFormat('es-EC', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${date}T00:00:00Z`));
export const shortDate = (date: string) =>
  new Intl.DateTimeFormat('es-EC', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(`${date}T00:00:00Z`));
export const timeRange = (s: { startTime: string; endTime: string }) =>
  `${s.startTime} - ${s.endTime}`;
export function timeRanges<T extends { startTime: string; endTime: string }>(
  rows: T[],
) {
  return [...new Map(rows.map((r) => [timeRange(r), r])).values()].sort(
    (a, b) =>
      a.startTime.localeCompare(b.startTime) ||
      a.endTime.localeCompare(b.endTime),
  );
}

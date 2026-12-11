import { useCallback, useEffect, useRef, useState } from "react";
import type { BackendOrderDetail } from "../../../services/api/ordersApi";
import { addDays, listSlots, type Slot } from "../../../services/api/slotsApi";
import {
  AVAILABILITY_DAYS,
  dateOf,
  eligibleSlots,
  operationalTime,
  previousSlot,
  remaining,
  type ScheduleLeg,
} from "./availability";

export function useScheduleAvailability(
  order: BackendOrderDetail,
  leg: ScheduleLeg,
) {
  const timezone = order.scheduling!.timezone;
  const cutoff = order.scheduling!.cutoffMinutes ?? 0;
  const inbound = previousSlot(order, "INBOUND");
  const pickupEnd = inbound ? `${dateOf(inbound)} ${inbound.endTime}` : "";
  const [slots, setSlots] = useState<Slot[]>([]);
  const [date, setDate] = useState("");
  const [slotId, setSlotId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const load = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setError("");
    setSlotId("");
    const earliest = operationalTime(timezone, cutoff);
    const from = earliest.slice(0, 10);
    try {
      const rows = await listSlots({
        facilityId: order.facilityId,
        context:
          leg === "INBOUND"
            ? "DRIVER_PICKUP"
            : order.mode === "HOME_HOME"
              ? "DRIVER_DELIVERY"
              : "FACILITY_PICKUP",
        from,
        to: addDays(from, AVAILABILITY_DAYS - 1),
      });
      if (request !== generation.current) return;
      const eligible = eligibleSlots(rows, earliest, pickupEnd, leg);
      setSlots(eligible);
      setDate((current) =>
        eligible.some((s) => dateOf(s) === current)
          ? current
          : dateOf(
              eligible.find((s) => remaining(s) > 0) ??
                eligible[0] ?? { date: "" },
            ),
      );
    } catch (e) {
      if (request === generation.current)
        setError(
          e instanceof Error
            ? e.message
            : "No se pudieron consultar los horarios disponibles.",
        );
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, [order.facilityId, order.mode, leg, timezone, cutoff, pickupEnd]);
  useEffect(() => {
    void load();
    return () => {
      generation.current++;
    };
  }, [load]);
  return {
    slots,
    date,
    slotId,
    loading,
    error,
    load,
    setSlotId,
    selectDate: (next: string) => {
      setDate(next);
      setSlotId("");
    },
    selected: slots.find(
      (s) => s.id === slotId && dateOf(s) === date && remaining(s) > 0,
    ),
    today: operationalTime(timezone).slice(0, 10),
  };
}

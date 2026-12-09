"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  ApiError,
  ConsignmentSummary,
  TripEconomics,
  api,
  isMockMode,
} from "@/lib/api";
import { CITY_HUBS } from "@/lib/corridors";
import { BOOKED_PLACEMENTS } from "@/lib/driverMock";
import { DEFAULT_TRUCK } from "@/lib/loadPlanner";

export type TripPhase = "IDLE" | "MATCHING" | "OFFERED" | "ACCEPTED" | "DECLINED";

export interface BroadcastForm {
  origin: string;
  destination: string;
  capacityKg: number;
  deadlineMinutes: number;
}

interface DriverState {
  truck: typeof DEFAULT_TRUCK;
  booked: typeof BOOKED_PLACEMENTS;
  phase: TripPhase;
  tripId: number | null;
  matched: ConsignmentSummary[];
  economics: TripEconomics | null;
  selectedIds: number[];
  lastForm: BroadcastForm | null;
  mapsUrl: string | null;
  advanceAmount: number | null;
  online: boolean;
  error: string | null;
  setOnline: (v: boolean) => void;
  toggleSelected: (id: number) => void;
  broadcast: (form: BroadcastForm) => Promise<void>;
  confirm: () => Promise<void>;
  decline: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<DriverState | null>(null);

export function useDriver(): DriverState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useDriver must be used inside <DriverProvider>");
  return v;
}

function hub(name: string) {
  return CITY_HUBS.find((h) => h.name === name) ?? CITY_HUBS[0];
}

export function DriverProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<TripPhase>("IDLE");
  const [tripId, setTripId] = useState<number | null>(null);
  const [matched, setMatched] = useState<ConsignmentSummary[]>([]);
  const [economics, setEconomics] = useState<TripEconomics | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [lastForm, setLastForm] = useState<BroadcastForm | null>(null);
  const [mapsUrl, setMapsUrl] = useState<string | null>(null);
  const [advanceAmount, setAdvanceAmount] = useState<number | null>(null);
  const [online, setOnline] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const broadcast = useCallback(async (form: BroadcastForm) => {
    setError(null);
    setPhase("MATCHING");
    setLastForm(form);
    try {
      const o = hub(form.origin);
      const d = hub(form.destination);
      const res = await api.matchTrip({
        origin_name: o.name,
        origin_lat: o.lat,
        origin_lon: o.lon,
        dest_name: d.name,
        dest_lat: d.lat,
        dest_lon: d.lon,
        vehicle_capacity_kg: form.capacityKg,
        deadline_minutes: form.deadlineMinutes,
        buffer_meters: 15000,
      });
      setTripId(res.trip_id);
      setMatched(res.matched_consignments);
      setEconomics(res.economics);
      setSelectedIds(res.matched_consignments.map((c) => c.id));
      setPhase("OFFERED");
    } catch (e) {
      setPhase("IDLE");
      setError(e instanceof ApiError ? e.message : "Could not reach the server.");
    }
  }, []);

  const confirm = useCallback(async () => {
    if (tripId == null) return;
    setError(null);
    const all = matched.length > 0 && selectedIds.length === matched.length;
    if (!all && !isMockMode()) {
      // API_CONTRACTS.md has no partial accept: a bundle is accepted whole.
      setError(
        "Partial pickup is not supported by the backend yet. Select every load or decline the bundle."
      );
      return;
    }
    try {
      const res = await api.acceptTrip(tripId);
      setMapsUrl(res.google_maps_url);
      setAdvanceAmount(res.advance_amount);
      setPhase("ACCEPTED");
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setError("This bundle was just accepted by another driver.");
        setPhase("IDLE");
      } else {
        setError(e instanceof ApiError ? e.message : "Could not accept the trip.");
      }
    }
  }, [tripId, matched.length, selectedIds.length]);

  const decline = useCallback(async () => {
    if (tripId == null) return;
    setError(null);
    try {
      await api.declineTrip(tripId);
      setPhase("DECLINED");
      setMatched([]);
      setEconomics(null);
      setSelectedIds([]);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not decline the trip.");
    }
  }, [tripId]);

  const refresh = useCallback(async () => {
    if (lastForm && (phase === "OFFERED" || phase === "DECLINED")) {
      await broadcast(lastForm);
    } else {
      await new Promise((r) => setTimeout(r, 500));
    }
  }, [lastForm, phase, broadcast]);

  const toggleSelected = useCallback((id: number) => {
    setSelectedIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }, []);

  const value = useMemo<DriverState>(
    () => ({
      truck: DEFAULT_TRUCK,
      booked: BOOKED_PLACEMENTS,
      phase,
      tripId,
      matched,
      economics,
      selectedIds,
      lastForm,
      mapsUrl,
      advanceAmount,
      online,
      error,
      setOnline,
      toggleSelected,
      broadcast,
      confirm,
      decline,
      refresh,
    }),
    [
      phase, tripId, matched, economics, selectedIds, lastForm, mapsUrl,
      advanceAmount, online, error, toggleSelected, broadcast, confirm, decline, refresh,
    ]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}


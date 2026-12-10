"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ActiveTripResponse,
  ApiError,
  ConsignmentStatus,
  ConsignmentSummary,
  TripEconomics,
  api,
} from "@/lib/api";
import { CITY_HUBS } from "@/lib/corridors";
import { DEFAULT_TRUCK, type Placement } from "@/lib/loadPlanner";
import { GpsFix, useGpsTelemetry } from "./useGpsTelemetry";
import { useKycSync } from "@/lib/useSessionUser";

export type TripPhase = "IDLE" | "MATCHING" | "OFFERED" | "ACCEPTED" | "DECLINED";

export interface BroadcastForm {
  origin: string;
  destination: string;
  capacityKg: number;
  deadlineMinutes: number;
  /** Truck cargo volume in m3 for the 3D capacity check. */
  capacityCbm?: number;
  /** Avoid city heavy-truck no-entry hours when planning. */
  enforceCurfew?: boolean;
}

/** A stop inside a city no-entry zone (route_steps `no_entry_zone` / `hub_handoff_recommended`). */
export interface RouteNotice {
  city: string;
  stop: string;
  type: string;
  handoff: boolean;
}

interface DriverState {
  truck: typeof DEFAULT_TRUCK;
  /** Cargo already on the truck. The API does not expose this yet, so it starts empty. */
  booked: Placement[];
  phase: TripPhase;
  tripId: number | null;
  matched: ConsignmentSummary[];
  economics: TripEconomics | null;
  routeNotices: RouteNotice[];
  selectedIds: number[];
  lastForm: BroadcastForm | null;
  mapsUrl: string | null;
  advanceAmount: number | null;
  online: boolean;
  error: string | null;
  /** true while an accept request is in flight (disable the Accept button) */
  confirming: boolean;
  /** true until the first check for an already-accepted trip has finished */
  hydrating: boolean;
  /** consignments the driver confirmed (subset of `matched`) */
  acceptedIds: number[];
  progress: Record<number, ConsignmentStatus>;
  settlement: Record<number, string>;
  streaming: boolean;
  fix: GpsFix | null;
  lastSentAt: number | null;
  sentCount: number;
  gpsError: string | null;
  setStreaming: (v: boolean) => void;
  verifyPickup: (consignmentId: number, otp: string, overrideCode?: string) => Promise<void>;
  verifyDelivery: (consignmentId: number, otp: string, podPhotoUrl: string, overrideCode?: string) => Promise<void>;
  setOnline: (v: boolean) => void;
  toggleSelected: (id: number) => void;
  broadcast: (form: BroadcastForm) => Promise<void>;
  confirm: () => Promise<void>;
  decline: () => Promise<void>;
  refresh: () => Promise<void>;
}

const NO_BOOKED: Placement[] = [];

const Ctx = createContext<DriverState | null>(null);

export function useDriver(): DriverState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useDriver must be used inside <DriverProvider>");
  return v;
}

/** Pull city no-entry notices out of the optimizer's route steps. */
function noticesFrom(steps: Array<Record<string, unknown>> | undefined): RouteNotice[] {
  const out: RouteNotice[] = [];
  for (const s of steps ?? []) {
    const city = typeof s.no_entry_zone === "string" ? s.no_entry_zone : null;
    if (!city) continue;
    out.push({
      city,
      stop: typeof s.name === "string" ? s.name : city,
      type: typeof s.type === "string" ? s.type : "STOP",
      handoff: s.hub_handoff_recommended === true,
    });
  }
  return out;
}

function hub(name: string) {
  return CITY_HUBS.find((h) => h.name === name) ?? CITY_HUBS[0];
}

export function DriverProvider({ children }: { children: ReactNode }) {
  useKycSync();
  const [phase, setPhase] = useState<TripPhase>("IDLE");
  const [tripId, setTripId] = useState<number | null>(null);
  const [matched, setMatched] = useState<ConsignmentSummary[]>([]);
  const [economics, setEconomics] = useState<TripEconomics | null>(null);
  const [routeNotices, setRouteNotices] = useState<RouteNotice[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [lastForm, setLastForm] = useState<BroadcastForm | null>(null);
  const [mapsUrl, setMapsUrl] = useState<string | null>(null);
  const [advanceAmount, setAdvanceAmount] = useState<number | null>(null);
  const [online, setOnline] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [hydrating, setHydrating] = useState(true);
  const inFlight = useRef(false);
  const phaseRef = useRef<TripPhase>("IDLE");
  const [acceptedIds, setAcceptedIds] = useState<number[]>([]);
  const [progress, setProgress] = useState<Record<number, ConsignmentStatus>>({});
  const [settlement, setSettlement] = useState<Record<number, string>>({});
  const [streaming, setStreaming] = useState(false);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  /** Load the server's open trip into state (reload, direct visit, other device, or a duplicate Accept). */
  const adoptActive = useCallback((a: ActiveTripResponse) => {
    const ids = a.consignments.map((c) => c.id);
    setTripId(a.trip_id);
    setMatched(a.consignments);
    setSelectedIds(ids);
    setAcceptedIds(ids);
    setProgress(Object.fromEntries(a.consignments.map((c) => [c.id, c.status])));
    setMapsUrl(a.google_maps_url);
    setAdvanceAmount(a.advance_amount);
    setEconomics(null);
    setPhase("ACCEPTED");
  }, []);

  /** Ask the server for the open trip and mirror it. `quiet` re-syncs never flash a loading state. */
  const syncActive = useCallback(async () => {
    if (inFlight.current) return;
    try {
      const a = await api.getActiveTrip();
      if (inFlight.current) return;
      if (a) {
        adoptActive(a);
      } else if (phaseRef.current === "ACCEPTED") {
        // Admin released / reassigned the trip: nothing is open on the server any more.
        setPhase("IDLE");
        setTripId(null);
        setMatched([]);
        setAcceptedIds([]);
        setProgress({});
        setSelectedIds([]);
        setMapsUrl(null);
        setAdvanceAmount(null);
      }
    } catch {
      /* keep what we have; the next tick retries */
    }
  }, [adoptActive]);

  // First load: hydrate from GET /trips/active (never overwrite a trip the driver just accepted).
  useEffect(() => {
    let alive = true;
    api
      .getActiveTrip()
      .then((a) => {
        if (alive && a && phaseRef.current === "IDLE") adoptActive(a);
      })
      .catch(() => undefined)
      .finally(() => alive && setHydrating(false));
    return () => {
      alive = false;
    };
  }, [adoptActive]);

  // Re-sync when the driver comes back to the tab (admin may have reassigned or released the trip).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void syncActive();
    };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [syncActive]);

  // Once every accepted load is delivered the trip is closed server-side (location posts would 400).
  const tripDone = acceptedIds.length > 0 && acceptedIds.every((id) => progress[id] === "DELIVERED");
  const sharing = streaming && !tripDone;
  const gps = useGpsTelemetry(tripId, sharing && phase === "ACCEPTED");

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
        ...(form.capacityCbm ? { vehicle_capacity_cbm: form.capacityCbm } : {}),
        ...(form.enforceCurfew ? { enforce_curfew_windows: true } : {}),
      });
      setRouteNotices(noticesFrom(res.route_steps));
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
    if (tripId == null || inFlight.current || phaseRef.current === "ACCEPTED") return;
    setError(null);
    if (selectedIds.length === 0) {
      setError("Select at least one load, or decline the bundle.");
      return;
    }
    inFlight.current = true;
    setConfirming(true);
    // Send ids only for a partial pick (3C); omitting them accepts the whole bundle.
    const partial = selectedIds.length < matched.length;
    try {
      const res = await api.acceptTrip(tripId, partial ? selectedIds : undefined);
      setMapsUrl(res.google_maps_url);
      setAdvanceAmount(res.advance_amount);
      setAcceptedIds(selectedIds);
      setProgress(Object.fromEntries(selectedIds.map((id) => [id, "ASSIGNED" as ConsignmentStatus])));
      setPhase("ACCEPTED");
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        // Either another driver won, or our own earlier tap already went through: ask the server.
        const active = await api.getActiveTrip().catch(() => null);
        if (active && active.trip_id === tripId) {
          adoptActive(active);
        } else if ((phaseRef.current as TripPhase) !== "ACCEPTED") {
          setError("This bundle was just accepted by another driver.");
          setPhase("IDLE");
        }
      } else {
        setError(e instanceof ApiError ? e.message : "Could not accept the trip.");
      }
    } finally {
      inFlight.current = false;
      setConfirming(false);
    }
  }, [tripId, matched.length, selectedIds, adoptActive]);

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

  const requireFix = useCallback((): GpsFix => {
    if (!gps.fix) {
      throw new Error("Turn on location sharing first. We need your position to verify at the gate.");
    }
    return gps.fix;
  }, [gps.fix]);

  const verifyPickup = useCallback(
    async (consignmentId: number, otp: string, overrideCode?: string) => {
      const f = requireFix();
      const res = await api.verifyPickup(consignmentId, {
        otp,
        lat: f.lat,
        lon: f.lon,
        ...(overrideCode ? { override_code: overrideCode } : {}),
      });
      setProgress((p) => ({ ...p, [consignmentId]: res.status }));
    },
    [requireFix]
  );

  const verifyDelivery = useCallback(
    async (consignmentId: number, otp: string, podPhotoUrl: string, overrideCode?: string) => {
      const f = requireFix();
      const res = await api.verifyDelivery(consignmentId, {
        otp,
        pod_photo_url: podPhotoUrl,
        lat: f.lat,
        lon: f.lon,
        ...(overrideCode ? { override_code: overrideCode } : {}),
      });
      setProgress((p) => ({ ...p, [consignmentId]: res.status }));
      setSettlement((p) => ({ ...p, [consignmentId]: res.settlement_status }));
    },
    [requireFix]
  );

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
      booked: NO_BOOKED,
      phase,
      tripId,
      matched,
      economics,
      routeNotices,
      selectedIds,
      lastForm,
      mapsUrl,
      advanceAmount,
      online,
      error,
      confirming,
      hydrating,
      acceptedIds,
      progress,
      settlement,
      streaming: sharing,
      fix: gps.fix,
      lastSentAt: gps.lastSentAt,
      sentCount: gps.sentCount,
      gpsError: gps.error,
      setStreaming,
      verifyPickup,
      verifyDelivery,
      setOnline,
      toggleSelected,
      broadcast,
      confirm,
      decline,
      refresh,
    }),
    [
      phase, tripId, matched, economics, routeNotices, selectedIds, lastForm, mapsUrl,
      advanceAmount, online, error, confirming, hydrating, toggleSelected, broadcast, confirm, decline, refresh,
      acceptedIds, progress, settlement, sharing, gps.fix, gps.lastSentAt,
      gps.sentCount, gps.error, verifyPickup, verifyDelivery,
    ]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}


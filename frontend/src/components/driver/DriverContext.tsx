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
  isMockMode,
} from "@/lib/api";
import { CITY_HUBS } from "@/lib/corridors";
import { BOOKED_PLACEMENTS } from "@/lib/driverMock";
import { DEFAULT_TRUCK } from "@/lib/loadPlanner";
import { GpsFix, GpsMode, useGpsTelemetry } from "./useGpsTelemetry";
import type { LatLon } from "@/lib/geo";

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
  /** true while an accept request is in flight (disable the Accept button) */
  confirming: boolean;
  /** true until the first check for an already-accepted trip has finished */
  hydrating: boolean;
  /** consignments the driver confirmed (subset of `matched`) */
  acceptedIds: number[];
  progress: Record<number, ConsignmentStatus>;
  settlement: Record<number, string>;
  streaming: boolean;
  gpsMode: GpsMode;
  fix: GpsFix | null;
  lastSentAt: number | null;
  sentCount: number;
  gpsError: string | null;
  setStreaming: (v: boolean) => void;
  setGpsMode: (m: GpsMode) => void;
  pinTo: (p: LatLon | null) => void;
  verifyPickup: (consignmentId: number, otp: string) => Promise<void>;
  verifyDelivery: (consignmentId: number, otp: string, podPhotoUrl: string) => Promise<void>;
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
  const [confirming, setConfirming] = useState(false);
  const [hydrating, setHydrating] = useState(!isMockMode());
  const inFlight = useRef(false);
  const phaseRef = useRef<TripPhase>("IDLE");
  const [acceptedIds, setAcceptedIds] = useState<number[]>([]);
  const [progress, setProgress] = useState<Record<number, ConsignmentStatus>>({});
  const [settlement, setSettlement] = useState<Record<number, string>>({});
  const [streaming, setStreaming] = useState(false);
  const [gpsMode, setGpsMode] = useState<GpsMode>("SIMULATED");

  // Real drivers default to their phone GPS; demo mode keeps the simulated drive.
  useEffect(() => {
    if (!isMockMode()) queueMicrotask(() => setGpsMode("LIVE"));
  }, []);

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

  // Hydrate from GET /trips/active once per mount (live mode only).
  useEffect(() => {
    if (isMockMode()) return;
    let alive = true;
    api
      .getActiveTrip()
      .then((a) => {
        // Never overwrite a trip the driver is already working with in this session.
        if (alive && a && phaseRef.current === "IDLE") adoptActive(a);
      })
      .catch(() => undefined)
      .finally(() => alive && setHydrating(false));
    return () => {
      alive = false;
    };
  }, [adoptActive]);

  // Once every accepted load is delivered the trip is closed server-side (location posts would 400).
  const tripDone = acceptedIds.length > 0 && acceptedIds.every((id) => progress[id] === "DELIVERED");
  const sharing = streaming && !tripDone;
  const gps = useGpsTelemetry(tripId, sharing && phase === "ACCEPTED", gpsMode);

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
    async (consignmentId: number, otp: string) => {
      const f = requireFix();
      const res = await api.verifyPickup(consignmentId, { otp, lat: f.lat, lon: f.lon });
      setProgress((p) => ({ ...p, [consignmentId]: res.status }));
    },
    [requireFix]
  );

  const verifyDelivery = useCallback(
    async (consignmentId: number, otp: string, podPhotoUrl: string) => {
      const f = requireFix();
      const res = await api.verifyDelivery(consignmentId, {
        otp,
        pod_photo_url: podPhotoUrl,
        lat: f.lat,
        lon: f.lon,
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
      confirming,
      hydrating,
      acceptedIds,
      progress,
      settlement,
      streaming: sharing,
      gpsMode,
      fix: gps.fix,
      lastSentAt: gps.lastSentAt,
      sentCount: gps.sentCount,
      gpsError: gps.error,
      setStreaming,
      setGpsMode,
      pinTo: gps.pinTo,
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
      phase, tripId, matched, economics, selectedIds, lastForm, mapsUrl,
      advanceAmount, online, error, confirming, hydrating, toggleSelected, broadcast, confirm, decline, refresh,
      acceptedIds, progress, settlement, sharing, gpsMode, gps.fix, gps.lastSentAt,
      gps.sentCount, gps.error, gps.pinTo, verifyPickup, verifyDelivery,
    ]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}


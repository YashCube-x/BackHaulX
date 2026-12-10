"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { CountUp, Reveal } from "@/components/motion/primitives";
import { useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock,
  Copy,
  KeyRound,
  MapPin,
  Package,
  PlusCircle,
  RefreshCw,
  Truck,
} from "lucide-react";
import {
  api,
  ApiError,
  ConsignmentSummary,
  CreateConsignmentResponse,
  Dispute,
  QuoteResponse,
} from "@/lib/api";
import { CargoFields, EMPTY_CARGO, cargoPayload, type CargoValue } from "@/components/shipper/CargoFields";
import { LoadActions } from "@/components/shipper/LoadActions";
import { CITY_HUBS } from "@/lib/corridors";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDistance, haversineM } from "@/lib/geo";
import { NumInput } from "@/components/NumInput";

function toLocalDatetimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** "Agra (Sikandra Industrial Area)" -> { city: "Agra", detail: "Sikandra Industrial Area" } */
function splitPlace(raw: string | undefined): { city: string; detail: string } | null {
  if (!raw) return null;
  const m = raw.match(/^(.*?)\s*\((.*)\)\s*$/);
  if (m) return { city: m[1].trim(), detail: m[2].trim() };
  return { city: raw.trim(), detail: "" };
}

/** Pickup / drop for a load. The API gives pickup_name + dropoff_name; otherwise fall back to a trailing "(A -> B)" in the title. */
function routeOf(item: ConsignmentSummary) {
  let from = item.pickup_name;
  let to = item.dropoff_name;
  if (!from || !to) {
    const m = item.title.match(/\(([^()]+?)\s*(?:->|→)\s*([^()]+?)\)\s*$/);
    if (m) {
      from = from ?? m[1];
      to = to ?? m[2];
    }
  }
  const a = splitPlace(from);
  const b = splitPlace(to);
  if (!a || !b) return null;
  const km =
    item.pickup_lat != null && item.pickup_lon != null && item.dropoff_lat != null && item.dropoff_lon != null
      ? formatDistance(
          haversineM(
            { lat: item.pickup_lat, lon: item.pickup_lon },
            { lat: item.dropoff_lat, lon: item.dropoff_lon }
          )
        )
      : null;
  return { from: a, to: b, km };
}

function RouteRow({ item }: { item: ConsignmentSummary }) {
  const r = routeOf(item);
  if (!r) return null;
  return (
    <div className="mt-3 rounded-[5px] border border-[#E2E8F0] bg-white px-3 py-2.5" aria-label="Pickup and drop location">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-[#111111] bg-white" />
            Pickup
          </div>
          <p className="mt-0.5 truncate text-sm font-extrabold text-[#111111]">{r.from.city}</p>
          {r.from.detail && <p className="truncate text-[11px] text-slate-500">{r.from.detail}</p>}
        </div>

        <div className="flex min-w-14 flex-col items-center sm:min-w-24" title="Straight-line distance">
          <div className="flex w-full items-center">
            <span className="h-px flex-1 border-t border-dashed border-slate-400" />
            <Truck className="mx-1 h-3.5 w-3.5 shrink-0 text-[#111111]" />
            <span className="h-px flex-1 border-t border-dashed border-slate-400" />
          </div>
          {r.km && <span className="mt-0.5 font-mono text-[10px] font-bold text-slate-500">≈ {r.km}</span>}
        </div>

        <div className="min-w-0 text-right">
          <div className="flex items-center justify-end gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Drop
            <MapPin className="h-3.5 w-3.5 shrink-0 fill-[#F5C400] text-[#111111]" />
          </div>
          <p className="mt-0.5 truncate text-sm font-extrabold text-[#111111]">{r.to.city}</p>
          {r.to.detail && <p className="truncate text-[11px] text-slate-500">{r.to.detail}</p>}
        </div>
      </div>
    </div>
  );
}

export function ShipperPortalClient() {
  const searchParams = useSearchParams();

  const initialOriginIdx = Number(searchParams.get("origin") ?? "0");
  const initialDestIdx = Number(searchParams.get("dest") ?? "3");
  const initialWeight = Number(searchParams.get("weight") ?? "1200");

  const safeOrigin = CITY_HUBS[initialOriginIdx] ?? CITY_HUBS[0];
  const safeDest = CITY_HUBS[initialDestIdx] ?? CITY_HUBS[3];

  const [title, setTitle] = useState("");
  const [weightKg, setWeightKg] = useState(
    initialWeight > 0 ? initialWeight : 1200
  );
  const [pickupHubIdx, setPickupHubIdx] = useState(
    initialOriginIdx >= 0 && initialOriginIdx < CITY_HUBS.length
      ? initialOriginIdx
      : 0
  );
  const [dropoffHubIdx, setDropoffHubIdx] = useState(
    initialDestIdx >= 0 && initialDestIdx < CITY_HUBS.length
      ? initialDestIdx
      : 3
  );

  const [pickupName, setPickupName] = useState(safeOrigin.label);
  const [pickupLat, setPickupLat] = useState(safeOrigin.lat);
  const [pickupLon, setPickupLon] = useState(safeOrigin.lon);

  const [dropoffName, setDropoffName] = useState(safeDest.label);
  const [dropoffLat, setDropoffLat] = useState(safeDest.lat);
  const [dropoffLon, setDropoffLon] = useState(safeDest.lon);

  const [windowStart, setWindowStart] = useState(() =>
    toLocalDatetimeInputValue(new Date(Date.now() + 60 * 60 * 1000))
  );
  const [windowEnd, setWindowEnd] = useState(() =>
    toLocalDatetimeInputValue(new Date(Date.now() + 7 * 60 * 60 * 1000))
  );

  const [quotePreview, setQuotePreview] = useState<QuoteResponse | null>(null);
  const [consignments, setConsignments] = useState<ConsignmentSummary[]>([]);
  const [cargo, setCargo] = useState<CargoValue>(EMPTY_CARGO);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  // Hidden when the backend has no disputes endpoint yet (404/405), so the UI never shows a dead button.
  const [disputesAvailable, setDisputesAvailable] = useState(true);
  const [loadingList, setLoadingList] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdBanner, setCreatedBanner] =
    useState<CreateConsignmentResponse | null>(null);
  const [filterTab, setFilterTab] = useState<"ALL" | "ACTIVE" | "DELIVERED">(
    "ALL"
  );
  const [copiedOtp, setCopiedOtp] = useState<string | null>(null);

  const fetchDisputes = useCallback(async () => {
    try {
      setDisputes(await api.getMyDisputes());
      setDisputesAvailable(true);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 405)) setDisputesAvailable(false);
    }
  }, []);

  const fetchBookings = useCallback(async () => {
    setLoadingList(true);
    try {
      const items = await api.getMyConsignments();
      setConsignments(items);
      void fetchDisputes();
    } catch {
      // Keep existing list on transient error
    } finally {
      setLoadingList(false);
    }
  }, [fetchDisputes]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    void fetchBookings();
  }, [fetchBookings]);

  // Keep statuses fresh without a manual refresh: poll quietly while the tab is visible, and
  // refresh once more when the shipper returns to it. No loading flash, no list reset on errors.
  useEffect(() => {
    const quiet = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        setConsignments(await api.getMyConsignments());
        void fetchDisputes();
      } catch {
        /* keep the last good list */
      }
    };
    const id = window.setInterval(() => void quiet(), 8000);
    document.addEventListener("visibilitychange", quiet);
    window.addEventListener("focus", quiet);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", quiet);
      window.removeEventListener("focus", quiet);
    };
  }, [fetchDisputes]);

  useEffect(() => {
    if (weightKg <= 0) return;
    let cancelled = false;
    api
      .getQuote({
        origin_lat: pickupLat,
        origin_lon: pickupLon,
        dest_lat: dropoffLat,
        dest_lon: dropoffLon,
        weight_kg: weightKg,
      })
      .then((res) => {
        if (!cancelled) setQuotePreview(res);
      })
      .catch(() => {
        if (!cancelled) setQuotePreview(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pickupLat, pickupLon, dropoffLat, dropoffLon, weightKg]);

  const handlePickupHubSelect = (idx: number) => {
    setPickupHubIdx(idx);
    const hub = CITY_HUBS[idx];
    setPickupName(hub.label);
    setPickupLat(hub.lat);
    setPickupLon(hub.lon);
  };

  const handleDropoffHubSelect = (idx: number) => {
    setDropoffHubIdx(idx);
    const hub = CITY_HUBS[idx];
    setDropoffName(hub.label);
    setDropoffLat(hub.lat);
    setDropoffLon(hub.lon);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setCreatedBanner(null);

    if (!title.trim()) {
      setFormError("Please enter a consignment title / cargo description.");
      return;
    }
    if (weightKg <= 0) {
      setFormError("Weight must be greater than 0 kg.");
      return;
    }
    if (
      Number.isNaN(pickupLat) ||
      Number.isNaN(pickupLon) ||
      Number.isNaN(dropoffLat) ||
      Number.isNaN(dropoffLon)
    ) {
      setFormError("Valid pickup and dropoff coordinates are required.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createConsignment({
        title: title.trim(),
        weight_kg: weightKg,
        pickup_name: pickupName.trim(),
        pickup_lat: pickupLat,
        pickup_lon: pickupLon,
        dropoff_name: dropoffName.trim(),
        dropoff_lat: dropoffLat,
        dropoff_lon: dropoffLon,
        window_start: new Date(windowStart).toISOString(),
        window_end: new Date(windowEnd).toISOString(),
        ...cargoPayload(cargo),
      });
      setCreatedBanner(res);
      setTitle("");
      setCargo(EMPTY_CARGO);
      await fetchBookings();
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(`${err.error_code}: ${err.message}`);
      } else {
        setFormError("Failed to create consignment. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyOtp = async (key: string, otp: string) => {
    try {
      await navigator.clipboard.writeText(otp);
      setCopiedOtp(key);
      setTimeout(() => setCopiedOtp(null), 1500);
    } catch {
      setFormError("Could not copy the OTP automatically. Please select and copy it manually.");
      setTimeout(() => setFormError(null), 4000);
    }
  };

  const filteredConsignments = useMemo(() => {
    if (filterTab === "ALL") return consignments;
    if (filterTab === "DELIVERED") {
      return consignments.filter(
        (c) => c.status === "DELIVERED" || c.status === "SETTLED"
      );
    }
    return consignments.filter(
      (c) =>
        c.status !== "DELIVERED" &&
        c.status !== "SETTLED" &&
        c.status !== "CANCELLED"
    );
  }, [consignments, filterTab]);

  const activeCount = consignments.filter(
    (c) =>
      c.status !== "DELIVERED" &&
      c.status !== "SETTLED" &&
      c.status !== "CANCELLED"
  ).length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <Reveal y={14}><div className="mb-8 flex flex-col justify-between gap-4 border-b border-[#E2E8F0] pb-6 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF6CC] px-3 py-1 text-xs font-bold text-[#111111] ring-1 ring-[#F5C400]/60">
            <Package className="h-3.5 w-3.5" />
            Shipper portal
          </span>
          <h1 className="font-display mt-2.5 text-3xl sm:text-4xl">
            Your shipments
          </h1>
          <p className="mt-1 text-sm text-slate-600">Book a load. Share the OTPs. Track it live.</p>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white px-4 py-2 text-right shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Active Loads
            </div>
            <div className="num text-xl font-black text-[#111111]">
              <CountUp to={activeCount} />
            </div>
          </div>
          <button
            type="button"
            onClick={() => void fetchBookings()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-4 py-2.5 text-sm font-semibold text-[#111111] shadow-xs hover:bg-slate-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${loadingList ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>
      </div></Reveal>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left: Post Consignment Form */}
        <section className="lg:col-span-5">
          <Reveal delay={0.1}>
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
            <div className="mb-5 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F5C400] text-[#111111] shadow-xs">
                <PlusCircle className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-base font-extrabold text-[#111111]">
                  New load
                </h2>
                <p className="text-xs text-slate-500">
                  Auto-matched within 15 km of the highway
                </p>
              </div>
            </div>

            {formError && (
              <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {formError}
              </div>
            )}

            {createdBanner && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ type: "spring", visualDuration: 0.4, bounce: 0.3 }}
                className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                    Consignment {createdBanner.tracking_code ?? `#${createdBanner.id}`} Created
                  </span>
                  <StatusBadge status={createdBanner.status} />
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-white px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Pickup OTP
                    </div>
                    <div className="font-mono text-lg font-black tracking-widest text-[#111111]">
                      {createdBanner.pickup_otp}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Delivery OTP
                    </div>
                    <div className="font-mono text-lg font-black tracking-widest text-[#111111]">
                      {createdBanner.delivery_otp}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="consignment-title"
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600"
                >
                  Cargo Title &amp; Packaging
                </label>
                <input
                  id="consignment-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Leather Footwear Cartons (45 Boxes)"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2.5 text-sm text-[#111111] placeholder:text-slate-400 focus:border-[#F5C400] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40"
                />
              </div>

              <div>
                <label
                  htmlFor="consignment-weight"
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600"
                >
                  Weight (kg)
                </label>
                <NumInput
                  id="consignment-weight"
                  type="number"
                  min={1}
                  max={10000}
                  required
                  value={weightKg}
                  onChange={(e) => setWeightKg(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2.5 font-mono text-sm font-bold text-[#111111] focus:border-[#F5C400] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40"
                />
              </div>

              <CargoFields value={cargo} onChange={setCargo} />

              {/* Pickup */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#111111]">
                    <MapPin className="h-3.5 w-3.5 text-slate-500" />
                    Pickup Location
                  </span>
                  <select
                    aria-label="Pickup hub"
                    value={pickupHubIdx}
                    onChange={(e) =>
                      handlePickupHubSelect(Number(e.target.value))
                    }
                    className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-semibold text-[#111111]"
                  >
                    {CITY_HUBS.map((hub, idx) => (
                      <option key={hub.name} value={idx}>
                        {hub.name}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  required
                  value={pickupName}
                  onChange={(e) => setPickupName(e.target.value)}
                  placeholder="Factory / Warehouse address"
                  className="mb-2 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#111111]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <NumInput
                    type="number"
                    step="0.0001"
                    required
                    value={pickupLat}
                    onChange={(e) => setPickupLat(Number(e.target.value))}
                    aria-label="Pickup Latitude"
                    className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700"
                  />
                  <NumInput
                    type="number"
                    step="0.0001"
                    required
                    value={pickupLon}
                    onChange={(e) => setPickupLon(Number(e.target.value))}
                    aria-label="Pickup Longitude"
                    className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700"
                  />
                </div>
              </div>

              {/* Dropoff */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#111111]">
                    <MapPin className="h-3.5 w-3.5 text-amber-500" />
                    Dropoff Location
                  </span>
                  <select
                    aria-label="Dropoff hub"
                    value={dropoffHubIdx}
                    onChange={(e) =>
                      handleDropoffHubSelect(Number(e.target.value))
                    }
                    className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-semibold text-[#111111]"
                  >
                    {CITY_HUBS.map((hub, idx) => (
                      <option key={hub.name} value={idx}>
                        {hub.name}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  required
                  value={dropoffName}
                  onChange={(e) => setDropoffName(e.target.value)}
                  placeholder="Receiver / Industrial Area"
                  className="mb-2 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#111111]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <NumInput
                    type="number"
                    step="0.0001"
                    required
                    value={dropoffLat}
                    onChange={(e) => setDropoffLat(Number(e.target.value))}
                    aria-label="Dropoff Latitude"
                    className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700"
                  />
                  <NumInput
                    type="number"
                    step="0.0001"
                    required
                    value={dropoffLon}
                    onChange={(e) => setDropoffLon(Number(e.target.value))}
                    aria-label="Dropoff Longitude"
                    className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700"
                  />
                </div>
              </div>

              {/* Time Window */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="window-start" className="mb-1 flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-slate-600">
                    <Clock className="h-3 w-3" />
                    Window Start
                  </label>
                  <input
                    id="window-start"
                    type="datetime-local"
                    required
                    value={windowStart}
                    onChange={(e) => setWindowStart(e.target.value)}
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-2.5 py-1.5 text-xs text-[#111111]"
                  />
                </div>
                <div>
                  <label htmlFor="window-end" className="mb-1 flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-slate-600">
                    <Clock className="h-3 w-3" />
                    Window End
                  </label>
                  <input
                    id="window-end"
                    type="datetime-local"
                    required
                    value={windowEnd}
                    onChange={(e) => setWindowEnd(e.target.value)}
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-2.5 py-1.5 text-xs text-[#111111]"
                  />
                </div>
              </div>

              {/* Pooled Rate Preview */}
              {quotePreview && (
                <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                      Estimated Pooled Rate
                    </div>
                    <div className="text-xs font-medium text-emerald-700">
                      Market FTL: ₹
                      {quotePreview.market_rate_inr.toLocaleString("en-IN")} (
                      {quotePreview.savings_pct}% savings)
                    </div>
                  </div>
                  <div className="font-mono text-xl font-black text-emerald-900 tabular-nums">
                    ₹{quotePreview.pooled_rate_inr.toLocaleString("en-IN")}
                  </div>
                </div>
              )}

              <motion.button
                type="submit"
                whileTap={{ scale: 0.97 }}
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#F5C400] px-4 py-3 text-sm font-extrabold text-[#111111] shadow-xs transition-colors hover:bg-[#E6B800] disabled:opacity-60"
              >
                {submitting ? "Posting..." : "Post load"}
              </motion.button>
            </form>
          </div>
          </Reveal>
        </section>

        {/* Right: Active Bookings + OTPs */}
        <section className="lg:col-span-7">
          <Reveal delay={0.2}>
          <div className="rounded-[5px] border border-[#E2E8F0] bg-white p-6 ">
            <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-base font-extrabold text-[#111111]">
                  My loads
                </h2>
                <p className="text-xs text-slate-500">Pickup OTP at loading. Delivery OTP after inspection.</p>
              </div>

              <div className="inline-flex rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] p-1">
                {(["ALL", "ACTIVE", "DELIVERED"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilterTab(tab)}
                    className={`relative rounded-[5px] px-3.5 py-1 text-xs font-bold transition-colors ${
                      filterTab === tab ? "text-white" : "text-slate-600 hover:text-[#111111]"
                    }`}
                  >
                    {filterTab === tab && (
                      <motion.span
                        layoutId="shipper-tab"
                        transition={{ type: "spring", visualDuration: 0.35, bounce: 0.2 }}
                        className="absolute inset-0 rounded-[5px] bg-[#111111]"
                      />
                    )}
                    <span className="relative">
                    {tab === "ALL"
                      ? "All"
                      : tab === "ACTIVE"
                      ? "Active"
                      : "Delivered"}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {loadingList ? (
              <div className="space-y-3">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-28 animate-pulse rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7]"
                  />
                ))}
              </div>
            ) : filteredConsignments.length === 0 ? (
              <div className="rounded-[5px] border border-dashed border-slate-300 py-12 text-center">
                <Package className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-2 text-sm font-bold text-[#111111]">
                  No consignments in this view
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Post your first load.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <AnimatePresence mode="popLayout" initial>
                {filteredConsignments.map((item, i) => (
                  <motion.article
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1], delay: Math.min(i, 6) * 0.05 }}
                    whileHover={{ y: -1 }}
                    className="rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] p-4 transition-colors hover:border-slate-300"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-500">
                            {item.tracking_code ?? `#${item.id}`}
                          </span>
                          <StatusBadge status={item.status} />
                          {item.assigned_trip_id && (
                            <span className="inline-flex items-center gap-1 rounded-[5px] bg-[#FFF6CC] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#111111]">
                              <Truck className="h-3 w-3" />
                              Trip #{item.assigned_trip_id}
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1.5 text-sm font-extrabold text-[#111111]">
                          {item.title}
                        </h3>
                        {item.status !== "CREATED" && item.status !== "CANCELLED" && (
                          <Link
                            href={`/track/${item.tracking_code ?? item.id}${item.assigned_trip_id ? `?trip=${item.assigned_trip_id}` : ""}`}
                            className="mt-2 inline-flex min-h-9 items-center gap-1 rounded-[5px] bg-[#111111] px-3 text-xs font-bold text-[#F5C400]"
                          >
                            <MapPin className="h-3.5 w-3.5" /> Track live
                          </Link>
                        )}
                      </div>

                      <div className="text-right">
                        <div className="num text-base font-black text-[#111111]">
                          ₹{item.offered_rate.toLocaleString("en-IN")}
                        </div>
                        <div className="font-mono text-xs text-slate-500 tabular-nums">
                          {item.weight_kg.toLocaleString("en-IN")} kg
                        </div>
                      </div>
                    </div>

                    <RouteRow item={item} />

                    {/* OTP Strip */}
                    <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#E2E8F0] pt-3">
                      <div className="flex items-center justify-between rounded-[5px] border border-[#E2E8F0] bg-white px-3 py-2">
                        <div>
                          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                            <KeyRound className="h-3 w-3 text-amber-500" />
                            Pickup OTP
                          </div>
                          <div className="font-mono text-base font-black tracking-widest text-[#111111]">
                            {item.pickup_otp}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyOtp(
                              `p-${item.id}`,
                              item.pickup_otp
                            )
                          }
                          className="rounded-[5px] p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#111111]"
                          title="Copy Pickup OTP"
                        >
                          {copiedOtp === `p-${item.id}` ? (
                            <Check className="h-4 w-4 text-[#10B981]" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                        </button>
                      </div>

                      <div className="flex items-center justify-between rounded-[5px] border border-[#E2E8F0] bg-white px-3 py-2">
                        <div>
                          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                            <KeyRound className="h-3 w-3 text-[#10B981]" />
                            Delivery OTP
                          </div>
                          <div className="font-mono text-base font-black tracking-widest text-[#111111]">
                            {item.delivery_otp}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyOtp(
                              `d-${item.id}`,
                              item.delivery_otp
                            )
                          }
                          className="rounded-[5px] p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#111111]"
                          title="Copy Delivery OTP"
                        >
                          {copiedOtp === `d-${item.id}` ? (
                            <Check className="h-4 w-4 text-[#10B981]" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <LoadActions
                      item={item}
                      disputes={disputes.filter((d) => d.consignment_id === item.id)}
                      disputesAvailable={disputesAvailable}
                      onChanged={() => void fetchBookings()}
                    />
                  </motion.article>
                ))}
                </AnimatePresence>
              </div>
            )}
          </div>
          </Reveal>
        </section>
      </div>
    </div>
  );
}

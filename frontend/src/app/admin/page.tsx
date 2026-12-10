"use client";

import dynamic from "next/dynamic";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  IndianRupee,
  LogOut,
  RefreshCw,
  RotateCcw,
  Truck,
  Maximize2,
  Minimize2,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import { RoleGate } from "@/components/auth/RoleGate";
import { getStoredUser, type AuthUser } from "@/lib/api";
import { adminFetch, adminLogout } from "./adminApi";
import type { AdminConsignmentItem, AdminTripFeature } from "./AdminMap";
import { ADMIN_PAGES, AdminSidebar, NAV } from "./AdminSidebar";
import type { DriverQueueItem } from "./DriverKycPanel";

const AdminMap = dynamic(() => import("./AdminMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center rounded-[5px] bg-neutral-100 text-sm text-neutral-500">
      Loading corridor map...
    </div>
  ),
});

type MapPanelProps = { trips: AdminTripFeature[]; consignments: AdminConsignmentItem[]; drivers: DriverQueueItem[] };
const NO_TRIPS: AdminTripFeature[] = [];
const NO_LOADS: AdminConsignmentItem[] = [];
const MapPanel = memo(function MapPanel({ trips, consignments, drivers }: MapPanelProps) {
  return <AdminMap trips={trips} consignments={consignments} drivers={drivers} />;
});

interface ControlTowerData {
  metrics: {
    total_consignments: number;
    active_trips: number;
    total_gross_billing_inr: number;
    total_shipper_savings_inr: number;
    total_driver_profit_inr: number;
  };
  trips: AdminTripFeature[];
  consignments: AdminConsignmentItem[];
}


export default function AdminControlTowerPage() {
  return (
    <RoleGate allow={["ADMIN"]}>
      <AdminControlTowerContent />
    </RoleGate>
  );
}


function AdminControlTowerContent() {
  const router = useRouter();
  const [me, setMe] = useState<AuthUser | null>(null);
  const [activeNav, setActiveNav] = useState<string>("overview");
  const [data, setData] = useState<ControlTowerData | null>(null);
  const [mapFull, setMapFull] = useState(false);
  const [drivers, setDrivers] = useState<DriverQueueItem[]>([]);
  const [loadFilter, setLoadFilter] = useState<string>("ALL");
  const [reassignTargets, setReassignTargets] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const busyKeyRef = useRef<string | null>(null);
  useEffect(() => {
    busyKeyRef.current = busyKey;
  }, [busyKey]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);


  const loadAll = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent === true;
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const [ct, drv] = await Promise.all([
        adminFetch<ControlTowerData>("/api/v1/admin/control-tower"),
        adminFetch<DriverQueueItem[]>("/api/v1/admin/drivers"),
      ]);
      setData(ct);
      setDrivers(drv);
      if (silent) setError(null);
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : "Failed to load Control Tower data.");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAll();
    }, 0);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible" && !busyKeyRef.current) {
        void loadAll({ silent: true });
      }
    }, 10000);
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible" && !busyKeyRef.current) {
        void loadAll({ silent: true });
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [loadAll]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read browser-only storage after hydration
    setMe(getStoredUser());
  }, []);

  // Highlight the sidebar item for the section currently in view.
  useEffect(() => {
    const els = NAV.map((n) => document.getElementById(n.id)).filter((e): e is HTMLElement => !!e);
    if (els.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActiveNav(hit.target.id);
      },
      { rootMargin: "-20% 0px -65% 0px" }
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [data]);

  useEffect(() => {
    if (!mapFull) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMapFull(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mapFull]);

  const goTo = (id: string) => {
    if (id in ADMIN_PAGES) {
      router.push(ADMIN_PAGES[id]);
      return;
    }
    setActiveNav(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleLogout = async () => {
    await adminLogout();
    router.push("/login?as=staff");
  };

  const pendingKyc = drivers.filter((d) => d.kyc_status === "PENDING").length;

  const filteredConsignments = useMemo(() => {
    const list = data?.consignments ?? [];
    if (loadFilter === "ALL") return list;
    return list.filter((c) => c.status === loadFilter);
  }, [data, loadFilter]);

  const activeTrips = useMemo(
    () =>
      (data?.trips ?? []).filter((t) =>
        ["MATCHED", "ASSIGNED", "IN_PROGRESS"].includes(t.status)
      ),
    [data]
  );

  const handleReassignConsignment = async (consignmentId: number, tripIdStr: string) => {
    setError(null);
    setNotice(null);
    const newTripId = tripIdStr ? Number(tripIdStr) : null;
    setBusyKey(`reassign-${consignmentId}`);
    try {
      await adminFetch(`/api/v1/admin/consignments/${consignmentId}/reassign`, {
        method: "POST",
        body: JSON.stringify({
          new_trip_id: newTripId,
          reason: newTripId ? `Reassigned to Trip #${newTripId}` : "Ops Control Tower release",
        }),
      });
      setNotice(
        newTripId
          ? `Consignment #${consignmentId} reassigned to Trip #${newTripId}.`
          : `Consignment #${consignmentId} released back to CREATED.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update consignment assignment.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleGeofenceOverride = async (consignmentId: number) => {
    setError(null);
    setNotice(null);
    setBusyKey(`geo-${consignmentId}`);
    try {
      const res = await adminFetch<{ override_code: string }>(
        `/api/v1/admin/consignments/${consignmentId}/geofence-override`,
        { method: "POST" }
      );
      setNotice(`Geofence override code for #${consignmentId}: ${res.override_code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not issue geofence override.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleUnlockOtp = async (consignmentId: number) => {
    setError(null);
    setNotice(null);
    setBusyKey(`otp-${consignmentId}`);
    try {
      await adminFetch(`/api/v1/admin/consignments/${consignmentId}/reset-otp-lock`, {
        method: "POST",
      });
      setNotice(`OTP attempt counter reset for consignment #${consignmentId}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset OTP lock.");
    } finally {
      setBusyKey(null);
    }
  };

  return (
      <div className="min-h-screen bg-[#FAFAF7] text-[#111111]">
        <AdminSidebar active={activeNav} onNavigate={goTo} pendingKyc={pendingKyc} me={me} onLogout={handleLogout} />

        <div className="lg:pl-60">
          <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-[#FAFAF7]/95">
            <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
              <div className="flex items-center gap-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-[5px] bg-[#F5C400] lg:hidden">
                  <Truck className="h-4 w-4 text-[#111111]" />
                </span>
                <h1 className="font-display text-xl font-extrabold tracking-tight">
                  {NAV.find((n) => n.id === activeNav)?.label ?? "Overview"}
                </h1>
                <span className="hidden text-xs font-semibold text-neutral-500 sm:inline">Ops Control Tower</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadAll()}
                  disabled={loading}
                  className="inline-flex items-center gap-2 rounded-[5px] border border-[#E2E8F0] bg-white px-3.5 py-1.5 text-sm font-bold hover:bg-neutral-50 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Logout"
                  className="inline-flex items-center rounded-[5px] border border-[#E2E8F0] bg-white p-2 hover:bg-neutral-50 cursor-pointer lg:hidden"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
            <nav className="flex gap-1 overflow-x-auto px-4 pb-2 lg:hidden" aria-label="Admin sections">
              {NAV.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => goTo(n.id)}
                  className={`shrink-0 rounded-[5px] px-3 py-1.5 text-xs font-bold cursor-pointer ${
                    activeNav === n.id ? "bg-[#111111] text-[#F5C400]" : "border border-[#E2E8F0] bg-white text-neutral-700"
                  }`}
                >
                  {n.label}
                </button>
              ))}
            </nav>
          </header>

        <main className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
          {error && (
            <div role="alert" className="rounded-[5px] border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
              {error}
            </div>
          )}
          {notice && (
            <div role="status" className="rounded-[5px] border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
              {notice}
            </div>
          )}

          {data && (
            <div id="overview" className="grid scroll-mt-32 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-[5px] border border-[#E2E8F0] bg-white p-5 ">
                <p className="text-xs font-semibold uppercase text-neutral-500">Active Trips</p>
                <p className="mt-2 flex items-center gap-2 text-2xl font-extrabold tabular-nums">
                  <Truck className="h-5 w-5 text-[#F5C400]" />
                  {data.metrics.active_trips}
                </p>
              </div>
              <div className="rounded-[5px] border border-[#E2E8F0] bg-white p-5 ">
                <p className="text-xs font-semibold uppercase text-neutral-500">Consignments</p>
                <p className="mt-2 text-2xl font-extrabold tabular-nums">
                  {data.metrics.total_consignments}
                </p>
              </div>
              <div className="rounded-[5px] border border-[#E2E8F0] bg-white p-5 ">
                <p className="text-xs font-semibold uppercase text-neutral-500">Gross Billing</p>
                <p className="mt-2 flex items-center gap-1 text-2xl font-extrabold tabular-nums">
                  <IndianRupee className="h-5 w-5" />
                  {data.metrics.total_gross_billing_inr.toLocaleString("en-IN")}
                </p>
              </div>
              <div className="rounded-[5px] border border-[#E2E8F0] bg-white p-5 ">
                <p className="text-xs font-semibold uppercase text-neutral-500">Shipper Savings</p>
                <p className="mt-2 flex items-center gap-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
                  <IndianRupee className="h-5 w-5" />
                  {data.metrics.total_shipper_savings_inr.toLocaleString("en-IN")}
                </p>
              </div>
              <div className="rounded-[5px] border border-[#E2E8F0] bg-white p-5 ">
                <p className="text-xs font-semibold uppercase text-neutral-500">Driver Net Profit</p>
                <p className="mt-2 flex items-center gap-1 text-2xl font-extrabold tabular-nums">
                  <IndianRupee className="h-5 w-5 text-[#F5C400]" />
                  {data.metrics.total_driver_profit_inr.toLocaleString("en-IN")}
                </p>
              </div>
            </div>
          )}

          <section
            id="live-map"
            className={
              mapFull
                ? "fixed inset-0 z-[60] flex flex-col bg-white p-3"
                : "scroll-mt-32 rounded-[5px] border border-[#E2E8F0] bg-white p-4 "
            }
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">15 km PostGIS Corridor Buffers &amp; Live Trucks</h2>
              <div className="flex items-center gap-3">
                <span className="hidden text-xs text-neutral-500 sm:inline">Hover a truck for trip details</span>
                <button
                  type="button"
                  onClick={() => setMapFull((v) => !v)}
                  aria-pressed={mapFull}
                  className="inline-flex items-center gap-1.5 rounded-[5px] bg-[#111111] px-3 py-1.5 text-xs font-bold text-[#F5C400] hover:opacity-90 cursor-pointer"
                >
                  {mapFull ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  {mapFull ? "Exit full screen" : "Full screen"}
                </button>
              </div>
            </div>
            <div className={`w-full overflow-hidden rounded-[5px] border border-[#E2E8F0] ${mapFull ? "min-h-0 flex-1" : "h-[380px]"}`}>
              <MapPanel trips={data?.trips ?? NO_TRIPS} consignments={data?.consignments ?? NO_LOADS} drivers={drivers} />
            </div>
          </section>

          <div className="grid gap-6">
            <section id="consignments" className="scroll-mt-32 rounded-[5px] border border-[#E2E8F0] bg-white p-5 ">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold">Consignment Monitoring &amp; Overrides</h2>
                <select
                  aria-label="Filter consignments by status"
                  value={loadFilter}
                  onChange={(e) => setLoadFilter(e.target.value)}
                  className="rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] px-2.5 py-1 text-xs font-bold"
                >
                  <option value="ALL">All statuses</option>
                  <option value="CREATED">CREATED</option>
                  <option value="CORRIDOR_MATCHED">CORRIDOR_MATCHED</option>
                  <option value="ASSIGNED">ASSIGNED</option>
                  <option value="PICKED_UP">PICKED_UP</option>
                  <option value="IN_TRANSIT">IN_TRANSIT</option>
                  <option value="DELIVERED">DELIVERED</option>
                </select>
              </div>
              <div className="mt-4 space-y-3">
                {loading && !data ? (
                  <p className="text-sm text-neutral-500">Loading consignments...</p>
                ) : filteredConsignments.length === 0 ? (
                  <p className="text-sm text-neutral-500">No consignments match this filter.</p>
                ) : (
                  filteredConsignments.map((c) => {
                    const mutable = c.status !== "DELIVERED" && c.status !== "SETTLED";
                    const selectedTrip = reassignTargets[c.id] ?? "";
                    return (
                      <div
                        key={c.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-[5px] border border-[#E2E8F0] p-3.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-bold">
                            #{c.id} {c.title}
                          </p>
                          <p className="text-xs text-neutral-600">
                            {c.status} • Trip #{c.assigned_trip_id ?? "Unassigned"} • ₹{c.offered_rate}
                            {c.volume_cbm != null ? ` • ${c.volume_cbm} m³` : ""}
                            {c.cargo_category ? ` • ${c.cargo_category}` : ""}
                            {c.settlement_status ? ` • Escrow: ${c.settlement_status}` : ""}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {mutable && (
                            <>
                              <select
                                aria-label={`Target trip for consignment ${c.id}`}
                                value={selectedTrip}
                                onChange={(e) =>
                                  setReassignTargets((prev) => ({
                                    ...prev,
                                    [c.id]: e.target.value,
                                  }))
                                }
                                className="rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] px-2 py-1 text-xs font-semibold"
                              >
                                <option value="">Release to CREATED</option>
                                {activeTrips.map((t) => (
                                  <option key={t.trip_id} value={String(t.trip_id)}>
                                    Trip #{t.trip_id} ({t.origin_name} → {t.dest_name})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={busyKey === `reassign-${c.id}`}
                                onClick={() => void handleReassignConsignment(c.id, selectedTrip)}
                                className="inline-flex items-center gap-1 rounded-[5px] border border-[#111111] px-3 py-1.5 text-xs font-bold hover:bg-[#F5C400] cursor-pointer disabled:opacity-50"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Apply
                              </button>
                            </>
                          )}
                          {mutable && (
                            <button
                              type="button"
                              disabled={busyKey === `geo-${c.id}`}
                              onClick={() => void handleGeofenceOverride(c.id)}
                              className="inline-flex items-center gap-1 rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-1.5 text-xs font-bold hover:bg-neutral-100 cursor-pointer disabled:opacity-50"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                              Geofence Code
                            </button>
                          )}
                          {c.otp_failed_attempts > 0 && (
                            <button
                              type="button"
                              disabled={busyKey === `otp-${c.id}`}
                              onClick={() => void handleUnlockOtp(c.id)}
                              className="inline-flex items-center gap-1 rounded-[5px] border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 cursor-pointer disabled:opacity-50"
                            >
                              <Unlock className="h-3.5 w-3.5" />
                              Unlock OTP ({c.otp_failed_attempts})
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>

        </main>
        </div>
      </div>
  );
}

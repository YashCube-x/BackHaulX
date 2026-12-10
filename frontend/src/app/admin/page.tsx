"use client";

import dynamic from "next/dynamic";
import { FormEvent, memo, useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ExternalLink,
  IdCard,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Package,
  RefreshCw,
  RotateCcw,
  Truck,
  Unlock,
  UserCog,
  UserPlus,
  XCircle,
} from "lucide-react";
import { RoleGate } from "@/components/auth/RoleGate";
import { clearAuthSession, getAccessToken, getStoredUser, type AuthUser } from "@/lib/api";
import type { AdminConsignmentItem, AdminTripFeature } from "./AdminMap";

const AdminMap = dynamic(() => import("./AdminMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center rounded-[5px] bg-neutral-100 text-sm text-neutral-500">
      Loading corridor map...
    </div>
  ),
});

type MapPanelProps = { trips: AdminTripFeature[]; consignments: AdminConsignmentItem[] };
const NO_TRIPS: AdminTripFeature[] = [];
const NO_LOADS: AdminConsignmentItem[] = [];
const MapPanel = memo(function MapPanel({ trips, consignments }: MapPanelProps) {
  return <AdminMap trips={trips} consignments={consignments} />;
});

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

interface DriverQueueItem {
  driver_id: number;
  name: string;
  phone: string;
  email: string;
  kyc_status: "PENDING" | "VERIFIED" | "REJECTED";
  license_no: string | null;
  vehicle_reg: string | null;
  vehicle_model: string | null;
  capacity_kg: number | null;
  doc_url: string | null;
}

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

async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.message || `Request failed (${res.status})`);
  }
  return payload as T;
}

function resolveDocHref(docUrl: string): string {
  if (docUrl.startsWith("http://") || docUrl.startsWith("https://")) return docUrl;
  return `${API_BASE}${docUrl.startsWith("/") ? "" : "/"}${docUrl}`;
}

export default function AdminControlTowerPage() {
  return (
    <RoleGate allow={["ADMIN"]}>
      <AdminControlTowerContent />
    </RoleGate>
  );
}

const ACTIVE_TRIP = new Set(["MATCHED", "ASSIGNED", "IN_PROGRESS"]);

const NAV = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "live-map", label: "Live Map", icon: MapIcon },
  { id: "trips", label: "Trips", icon: Truck },
  { id: "driver-kyc", label: "Driver KYC", icon: IdCard },
  { id: "consignments", label: "Consignments", icon: Package },
  { id: "staff", label: "Staff Accounts", icon: UserCog },
] as const;

function AdminControlTowerContent() {
  const router = useRouter();
  const [me, setMe] = useState<AuthUser | null>(null);
  const [activeNav, setActiveNav] = useState<string>("overview");
  const reduce = useReducedMotion();
  const fade = reduce ? { duration: 0 } : { duration: 0.18, ease: [0.22, 1, 0.36, 1] as const };
  const [data, setData] = useState<ControlTowerData | null>(null);
  const [drivers, setDrivers] = useState<DriverQueueItem[]>([]);
  const [kycFilter, setKycFilter] = useState<"ALL" | "PENDING" | "VERIFIED" | "REJECTED">("ALL");
  const [loadFilter, setLoadFilter] = useState<string>("ALL");
  const [reassignTargets, setReassignTargets] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Staff provisioning form
  const [staffName, setStaffName] = useState("");
  const [staffPhone, setStaffPhone] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [staffRole, setStaffRole] = useState<"HUB_STAFF" | "ADMIN" | "CUSTOMER">("HUB_STAFF");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ct, drv] = await Promise.all([
        adminFetch<ControlTowerData>("/api/v1/admin/control-tower"),
        adminFetch<DriverQueueItem[]>("/api/v1/admin/drivers"),
      ]);
      setData(ct);
      setDrivers(drv);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Control Tower data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAll();
    }, 0);
    return () => {
      window.clearTimeout(timer);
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

  const goTo = (id: string) => {
    setActiveNav(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleLogout = () => {
    clearAuthSession();
    router.push("/login?as=staff");
  };

  const pendingKyc = drivers.filter((d) => d.kyc_status === "PENDING").length;

  const filteredDrivers = useMemo(() => {
    if (kycFilter === "ALL") return drivers;
    return drivers.filter((d) => d.kyc_status === kycFilter);
  }, [drivers, kycFilter]);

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

  const handleKycDecision = async (driverId: number, status: "VERIFIED" | "REJECTED") => {
    setError(null);
    setNotice(null);
    const previous = drivers;
    // Optimistic: flip the row now so the UI answers instantly; roll back if the API refuses.
    setDrivers((prev) => prev.map((d) => (d.driver_id === driverId ? { ...d, kyc_status: status } : d)));
    setBusyKey(`kyc-${driverId}`);
    try {
      await adminFetch(`/api/v1/admin/drivers/${driverId}/kyc`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice(`Driver #${driverId} KYC updated to ${status}.`);
    } catch (err) {
      setDrivers(previous);
      setError(err instanceof Error ? err.message : "Could not update KYC status.");
    } finally {
      setBusyKey(null);
    }
  };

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

  const handleCreateStaff = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusyKey("staff-create");
    try {
      const created = await adminFetch<{ id: number; email: string; role: string }>(
        "/api/v1/admin/users",
        {
          method: "POST",
          body: JSON.stringify({
            name: staffName.trim(),
            phone: staffPhone.trim(),
            email: staffEmail.trim(),
            password: staffPassword,
            role: staffRole,
          }),
        }
      );
      setNotice(`Created ${created.role} account #${created.id} (${created.email}).`);
      setStaffName("");
      setStaffPhone("");
      setStaffEmail("");
      setStaffPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create user.");
    } finally {
      setBusyKey(null);
    }
  };

  return (
      <div className="min-h-screen bg-[#FAFAF7] text-[#111111]">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-[#111111] text-white lg:flex">
          <div className="flex items-center gap-2.5 px-5 py-5">
            <span className="flex h-8 w-8 items-center justify-center rounded-[5px] bg-[#F5C400]">
              <Truck className="h-4.5 w-4.5 text-[#111111]" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight">
              BackHaul<span className="ml-0.5 rounded-[3px] bg-[#F5C400] px-1 text-[#111111]">X</span>
            </span>
          </div>
          <nav className="mt-2 flex-1 space-y-1 px-3" aria-label="Admin sections">
            {NAV.map((n) => {
              const Icon = n.icon;
              const on = activeNav === n.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => goTo(n.id)}
                  className={`relative flex w-full items-center gap-3 rounded-[5px] px-3 py-2.5 text-left text-sm font-semibold cursor-pointer ${
                    on ? "bg-[#1E1E1E] text-[#F5C400]" : "text-neutral-300 hover:bg-[#1A1A1A] hover:text-white"
                  }`}
                >
                  {on && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-[2px] bg-[#F5C400]" />}
                  <Icon className="h-4 w-4" />
                  <span className="flex-1">{n.label}</span>
                  {n.id === "driver-kyc" && pendingKyc > 0 && (
                    <span className="rounded-[5px] bg-[#F5C400] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#111111]">
                      {pendingKyc}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
          <div className="border-t border-white/10 p-3">
            <div className="rounded-[5px] bg-[#1A1A1A] p-3">
              <p className="truncate text-sm font-semibold">{me?.name ?? "Admin"}</p>
              <span className="mt-1 inline-block rounded-[5px] bg-[#F5C400] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#111111]">
                {me?.role ?? "ADMIN"}
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-2 flex w-full items-center gap-2 rounded-[5px] px-3 py-2 text-sm font-semibold text-neutral-300 hover:bg-[#1A1A1A] hover:text-white cursor-pointer"
            >
              <LogOut className="h-4 w-4" /> Logout
            </button>
          </div>
        </aside>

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

          <section id="live-map" className="scroll-mt-32 rounded-[5px] border border-[#E2E8F0] bg-white p-4 ">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">15 km PostGIS Corridor Buffers &amp; Live Trucks</h2>
              <span className="text-xs text-neutral-500">
                GeoJSON LineStrings + Buffer Polygons
              </span>
            </div>
            <div className="h-[380px] w-full overflow-hidden rounded-[5px] border border-[#E2E8F0]">
              <MapPanel trips={data?.trips ?? NO_TRIPS} consignments={data?.consignments ?? NO_LOADS} />
            </div>
          </section>

          <section id="trips" className="scroll-mt-32 rounded-[5px] border border-[#E2E8F0] bg-white p-5 ">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Trips</h2>
              <span className="rounded-[5px] bg-[#FFF6CC] px-2.5 py-1 text-xs font-bold text-[#111111]">
                {activeTrips.length} active now
              </span>
            </div>
            {!data || data.trips.length === 0 ? (
              <p className="mt-4 text-sm text-neutral-500">No trips yet.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="text-xs uppercase text-neutral-500">
                    <tr>
                      <th className="py-2 pr-3">Trip</th>
                      <th className="py-2 pr-3">Route</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Driver</th>
                      <th className="py-2 pr-3">Loads</th>
                      <th className="py-2 pr-3">ETA</th>
                      <th className="py-2 text-right">Net profit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...activeTrips, ...data.trips.filter((t) => !ACTIVE_TRIP.has(t.status))].map((t) => (
                      <tr key={t.trip_id} className="border-t border-[#E2E8F0]">
                        <td className="py-2 pr-3 font-mono font-bold">#{t.trip_id}</td>
                        <td className="py-2 pr-3">{t.origin_name} → {t.dest_name}</td>
                        <td className="py-2 pr-3">
                          <span className={`rounded-[5px] px-2 py-0.5 text-xs font-bold ${ACTIVE_TRIP.has(t.status) ? "bg-emerald-100 text-emerald-800" : "bg-neutral-100 text-neutral-600"}`}>
                            {t.status.replace("_", " ")}
                          </span>
                        </td>
                        <td className="py-2 pr-3">#{t.driver_id}</td>
                        <td className="py-2 pr-3 tabular-nums">{data.consignments.filter((c) => c.assigned_trip_id === t.trip_id).length}</td>
                        <td className="py-2 pr-3 tabular-nums">{t.eta_minutes != null ? `${t.eta_minutes} min` : "—"}</td>
                        <td className="py-2 text-right tabular-nums">₹{t.net_profit_inr.toLocaleString("en-IN")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section id="driver-kyc" className="scroll-mt-32 rounded-[5px] border border-[#E2E8F0] bg-white p-5 ">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold">Driver KYC Approval Queue</h2>
                <div className="flex gap-1 rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] p-1">
                  {(["ALL", "PENDING", "VERIFIED", "REJECTED"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setKycFilter(tab)}
                      className={`relative rounded-[5px] px-2.5 py-1 text-[11px] font-bold cursor-pointer transition-colors duration-150 ${
                        kycFilter === tab ? "text-[#F5C400]" : "text-neutral-600 hover:text-[#111111]"
                      }`}
                    >
                      {kycFilter === tab && (
                        <motion.span
                          layoutId="kyc-tab-pill"
                          className="absolute inset-0 rounded-[5px] bg-[#111111]"
                          transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 36 }}
                        />
                      )}
                      <span className="relative">{tab}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-4 space-y-3">
                {loading && drivers.length === 0 ? (
                  <p className="text-sm text-neutral-500">Loading driver profiles...</p>
                ) : (
                  <AnimatePresence mode="popLayout" initial={false}>
                    {filteredDrivers.length === 0 ? (
                      <motion.p
                        key="empty"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={fade}
                        className="text-sm text-neutral-500"
                      >
                        No drivers match this filter.
                      </motion.p>
                    ) : (
                      filteredDrivers.map((d) => (
                        <motion.div
                          key={d.driver_id}
                          layout={reduce ? false : "position"}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={fade}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-[5px] border border-[#E2E8F0] p-3.5"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-bold">
                              {d.name}{" "}
                              <span
                                className={`ml-2 rounded-[5px] px-2 py-0.5 text-[11px] font-bold transition-colors duration-200 ${
                                  d.kyc_status === "VERIFIED"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : d.kyc_status === "REJECTED"
                                      ? "bg-rose-100 text-rose-800"
                                      : "bg-neutral-100"
                                }`}
                              >
                                {d.kyc_status}
                              </span>
                            </p>
                            <p className="text-xs text-neutral-600">
                              {d.vehicle_reg ?? "No vehicle"} • DL: {d.license_no ?? "Not submitted"} •{" "}
                              {d.capacity_kg ? `${d.capacity_kg} kg` : "—"}
                            </p>
                            {d.doc_url && (
                              <a
                                href={resolveDocHref(d.doc_url)}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 underline"
                              >
                                View KYC document <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <AnimatePresence mode="wait" initial={false}>
                              {d.kyc_status === "VERIFIED" ? (
                                <motion.span
                                  key="verified"
                                  initial={{ opacity: 0, scale: 0.85 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  exit={{ opacity: 0, scale: 0.9 }}
                                  transition={fade}
                                  className="inline-flex items-center gap-1 rounded-[5px] border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Verified
                                </motion.span>
                              ) : (
                                <motion.button
                                  key="verify"
                                  type="button"
                                  initial={{ opacity: 0, scale: 0.9 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  exit={{ opacity: 0, scale: 0.9 }}
                                  transition={fade}
                                  whileTap={reduce ? undefined : { scale: 0.96 }}
                                  disabled={busyKey === `kyc-${d.driver_id}`}
                                  onClick={() => void handleKycDecision(d.driver_id, "VERIFIED")}
                                  className="inline-flex items-center gap-1 rounded-[5px] bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Verify
                                </motion.button>
                              )}
                            </AnimatePresence>
                            <AnimatePresence mode="wait" initial={false}>
                              {d.kyc_status === "REJECTED" ? (
                                <motion.span
                                  key="rejected"
                                  initial={{ opacity: 0, scale: 0.85 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  exit={{ opacity: 0, scale: 0.9 }}
                                  transition={fade}
                                  className="inline-flex items-center gap-1 rounded-[5px] border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  Rejected
                                </motion.span>
                              ) : (
                                <motion.button
                                  key="reject"
                                  type="button"
                                  initial={{ opacity: 0, scale: 0.9 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  exit={{ opacity: 0, scale: 0.9 }}
                                  transition={fade}
                                  whileTap={reduce ? undefined : { scale: 0.96 }}
                                  disabled={busyKey === `kyc-${d.driver_id}`}
                                  onClick={() => void handleKycDecision(d.driver_id, "REJECTED")}
                                  className="inline-flex items-center gap-1 rounded-[5px] border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer disabled:opacity-50"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  Reject
                                </motion.button>
                              )}
                            </AnimatePresence>
                          </div>
                        </motion.div>
                      ))
                    )}
                  </AnimatePresence>
                )}
              </div>
            </section>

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

          <section id="staff" className="scroll-mt-32 rounded-[5px] border border-[#E2E8F0] bg-white p-5 ">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <UserPlus className="h-5 w-5 text-[#F5C400]" />
              Provision Staff &amp; Internal Accounts
            </h2>
            <p className="mt-1 text-xs text-neutral-500">
              Create HUB_STAFF, ADMIN, or CUSTOMER accounts (blocked from public /register).
            </p>
            <form onSubmit={handleCreateStaff} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <input
                type="text"
                required
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="Full name"
                className="rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                value={staffPhone}
                onChange={(e) => setStaffPhone(e.target.value)}
                placeholder="Phone (+91 ...)"
                className="rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2 text-sm"
              />
              <input
                type="email"
                required
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="Email"
                className="rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2 text-sm"
              />
              <input
                type="password"
                required
                minLength={6}
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                placeholder="Password (min 6)"
                className="rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2 text-sm"
              />
              <select
                aria-label="Account role"
                value={staffRole}
                onChange={(e) =>
                  setStaffRole(e.target.value as "HUB_STAFF" | "ADMIN" | "CUSTOMER")
                }
                className="rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2 text-sm font-semibold"
              >
                <option value="HUB_STAFF">HUB_STAFF</option>
                <option value="ADMIN">ADMIN</option>
                <option value="CUSTOMER">CUSTOMER</option>
              </select>
              <button
                type="submit"
                disabled={busyKey === "staff-create"}
                className="rounded-[5px] bg-[#111111] px-4 py-2 text-sm font-bold text-[#F5C400] hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                {busyKey === "staff-create" ? "Creating..." : "Create account"}
              </button>
            </form>
          </section>
        </main>
        </div>
      </div>
  );
}

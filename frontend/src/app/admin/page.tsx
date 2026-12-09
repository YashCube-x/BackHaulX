"use client";

import dynamic from "next/dynamic";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  IndianRupee,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Truck,
  Unlock,
  UserPlus,
  XCircle,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { RoleGate } from "@/components/auth/RoleGate";
import { getAccessToken, isMockMode } from "@/lib/api";
import type { AdminConsignmentItem, AdminTripFeature } from "./AdminMap";

const AdminMap = dynamic(() => import("./AdminMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center rounded-2xl bg-neutral-100 text-sm text-neutral-500">
      Loading corridor map...
    </div>
  ),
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

const DEMO_CONTROL_TOWER: ControlTowerData = {
  metrics: {
    total_consignments: 1,
    active_trips: 1,
    total_gross_billing_inr: 3150,
    total_shipper_savings_inr: 3420,
    total_driver_profit_inr: 2650,
  },
  trips: [
    {
      trip_id: 42,
      driver_id: 2,
      status: "IN_PROGRESS",
      origin_name: "Agra",
      dest_name: "Kanpur",
      buffer_meters: 15000,
      gross_billing_inr: 3150,
      detour_cost_inr: 500,
      net_profit_inr: 2650,
      last_lat: 27.1452,
      last_lon: 78.3891,
      eta_minutes: 115,
      route_geojson: {
        type: "LineString",
        coordinates: [
          [78.0081, 27.1767],
          [78.3957, 27.1591],
          [79.0215, 26.7855],
          [80.3319, 26.4499],
        ],
      },
      buffer_geojson: null,
    },
  ],
  consignments: [
    {
      id: 108,
      title: "Leather Footwear Cartons (Agra -> Kanpur)",
      status: "IN_TRANSIT",
      weight_kg: 1200,
      offered_rate: 3150,
      assigned_trip_id: 42,
      pickup_name: "Sikandra, Agra",
      pickup_lat: 27.2102,
      pickup_lon: 77.9511,
      dropoff_name: "Fazalganj, Kanpur",
      dropoff_lat: 26.4622,
      dropoff_lon: 80.3055,
      otp_failed_attempts: 0,
    },
  ],
};

const DEMO_DRIVERS: DriverQueueItem[] = [
  {
    driver_id: 2,
    name: "Rajesh Kumar",
    phone: "+91 98765 43210",
    email: "rajesh.driver@backhaulx.in",
    kyc_status: "VERIFIED",
    license_no: "UP8020150012345",
    vehicle_reg: "UP-80-BT-4921",
    vehicle_model: "Tata Prima 18T",
    capacity_kg: 18000,
    doc_url: "/uploads/seed-dl-rc.pdf",
  },
];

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

function AdminControlTowerContent() {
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
    if (isMockMode()) {
      setData(DEMO_CONTROL_TOWER);
      setDrivers(DEMO_DRIVERS);
      setLoading(false);
      return;
    }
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
    const onMock = () => void loadAll();
    window.addEventListener("backhaulx:mock-change", onMock);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("backhaulx:mock-change", onMock);
    };
  }, [loadAll]);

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
    setBusyKey(`kyc-${driverId}`);
    if (isMockMode()) {
      setDrivers((prev) =>
        prev.map((d) => (d.driver_id === driverId ? { ...d, kyc_status: status } : d))
      );
      setNotice(`Demo: Driver #${driverId} marked ${status}.`);
      setBusyKey(null);
      return;
    }
    try {
      await adminFetch(`/api/v1/admin/drivers/${driverId}/kyc`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice(`Driver #${driverId} KYC updated to ${status}.`);
      await loadAll();
    } catch (err) {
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
    if (isMockMode()) {
      setNotice(
        newTripId
          ? `Demo: Consignment #${consignmentId} reassigned to Trip #${newTripId}.`
          : `Demo: Consignment #${consignmentId} released back to CREATED.`
      );
      setBusyKey(null);
      return;
    }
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
    if (isMockMode()) {
      setNotice(`Demo: OTP lock cleared for consignment #${consignmentId}.`);
      setBusyKey(null);
      return;
    }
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
    if (isMockMode()) {
      setNotice(`Demo: Created ${staffRole} user (${staffEmail}).`);
      setStaffName("");
      setStaffPhone("");
      setStaffEmail("");
      setStaffPassword("");
      setBusyKey(null);
      return;
    }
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
        <Navbar />
        <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5C400] px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-[#111111]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Module 10 • Ops Control Tower
              </span>
              <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight">
                Live Corridors, KYC Queue &amp; Overrides
              </h1>
            </div>
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-bold shadow-xs hover:bg-neutral-50 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {error && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
              {error}
            </div>
          )}
          {notice && (
            <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
              {notice}
            </div>
          )}

          {data && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
                <p className="text-xs font-semibold uppercase text-neutral-500">Active Trips</p>
                <p className="mt-2 flex items-center gap-2 text-2xl font-extrabold tabular-nums">
                  <Truck className="h-5 w-5 text-[#F5C400]" />
                  {data.metrics.active_trips}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
                <p className="text-xs font-semibold uppercase text-neutral-500">Consignments</p>
                <p className="mt-2 text-2xl font-extrabold tabular-nums">
                  {data.metrics.total_consignments}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
                <p className="text-xs font-semibold uppercase text-neutral-500">Gross Billing</p>
                <p className="mt-2 flex items-center gap-1 text-2xl font-extrabold tabular-nums">
                  <IndianRupee className="h-5 w-5" />
                  {data.metrics.total_gross_billing_inr.toLocaleString("en-IN")}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
                <p className="text-xs font-semibold uppercase text-neutral-500">Shipper Savings</p>
                <p className="mt-2 flex items-center gap-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
                  <IndianRupee className="h-5 w-5" />
                  {data.metrics.total_shipper_savings_inr.toLocaleString("en-IN")}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
                <p className="text-xs font-semibold uppercase text-neutral-500">Driver Net Profit</p>
                <p className="mt-2 flex items-center gap-1 text-2xl font-extrabold tabular-nums">
                  <IndianRupee className="h-5 w-5 text-[#F5C400]" />
                  {data.metrics.total_driver_profit_inr.toLocaleString("en-IN")}
                </p>
              </div>
            </div>
          )}

          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">15 km PostGIS Corridor Buffers &amp; Live Trucks</h2>
              <span className="text-xs text-neutral-500">
                GeoJSON LineStrings + Buffer Polygons
              </span>
            </div>
            <div className="h-[380px] w-full overflow-hidden rounded-2xl border border-[#E2E8F0]">
              <AdminMap
                trips={data?.trips ?? []}
                consignments={data?.consignments ?? []}
              />
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold">Driver KYC Approval Queue</h2>
                <div className="flex gap-1 rounded-full border border-[#E2E8F0] bg-[#FAFAF7] p-1">
                  {(["ALL", "PENDING", "VERIFIED", "REJECTED"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setKycFilter(tab)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                        kycFilter === tab ? "bg-[#111111] text-[#F5C400]" : "text-neutral-600"
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-4 space-y-3">
                {loading && drivers.length === 0 ? (
                  <p className="text-sm text-neutral-500">Loading driver profiles...</p>
                ) : filteredDrivers.length === 0 ? (
                  <p className="text-sm text-neutral-500">No drivers match this filter.</p>
                ) : (
                  filteredDrivers.map((d) => (
                    <div
                      key={d.driver_id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] p-3.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-bold">
                          {d.name}{" "}
                          <span className="ml-2 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-bold">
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
                        <button
                          type="button"
                          disabled={busyKey === `kyc-${d.driver_id}`}
                          onClick={() => void handleKycDecision(d.driver_id, "VERIFIED")}
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Verify
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `kyc-${d.driver_id}`}
                          onClick={() => void handleKycDecision(d.driver_id, "REJECTED")}
                          className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold">Consignment Monitoring &amp; Overrides</h2>
                <select
                  aria-label="Filter consignments by status"
                  value={loadFilter}
                  onChange={(e) => setLoadFilter(e.target.value)}
                  className="rounded-lg border border-[#E2E8F0] bg-[#FAFAF7] px-2.5 py-1 text-xs font-bold"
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
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] p-3.5"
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
                                className="rounded-lg border border-[#E2E8F0] bg-[#FAFAF7] px-2 py-1 text-xs font-semibold"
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
                                className="inline-flex items-center gap-1 rounded-full border border-[#111111] px-3 py-1.5 text-xs font-bold hover:bg-[#F5C400] cursor-pointer disabled:opacity-50"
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
                              className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 cursor-pointer disabled:opacity-50"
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

          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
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
                className="rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                value={staffPhone}
                onChange={(e) => setStaffPhone(e.target.value)}
                placeholder="Phone (+91 ...)"
                className="rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2 text-sm"
              />
              <input
                type="email"
                required
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="Email"
                className="rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2 text-sm"
              />
              <input
                type="password"
                required
                minLength={6}
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                placeholder="Password (min 6)"
                className="rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2 text-sm"
              />
              <select
                aria-label="Account role"
                value={staffRole}
                onChange={(e) =>
                  setStaffRole(e.target.value as "HUB_STAFF" | "ADMIN" | "CUSTOMER")
                }
                className="rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2 text-sm font-semibold"
              >
                <option value="HUB_STAFF">HUB_STAFF</option>
                <option value="ADMIN">ADMIN</option>
                <option value="CUSTOMER">CUSTOMER</option>
              </select>
              <button
                type="submit"
                disabled={busyKey === "staff-create"}
                className="rounded-xl bg-[#111111] px-4 py-2 text-sm font-bold text-[#F5C400] hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                {busyKey === "staff-create" ? "Creating..." : "Create account"}
              </button>
            </form>
          </section>
        </main>
      </div>
  );
}

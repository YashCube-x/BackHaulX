"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  IndianRupee,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Truck,
  Unlock,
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
    total_consignments: 3,
    active_trips: 1,
    total_gross_billing_inr: 5630,
    total_shipper_savings_inr: 6420,
    total_driver_profit_inr: 4950,
  },
  trips: [
    {
      trip_id: 42,
      driver_id: 2,
      status: "IN_PROGRESS",
      origin_name: "Agra",
      dest_name: "Kanpur",
      buffer_meters: 15000,
      gross_billing_inr: 5630,
      detour_cost_inr: 680,
      net_profit_inr: 4950,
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
      buffer_geojson: {
        type: "Polygon",
        coordinates: [
          [
            [77.95, 27.31],
            [78.42, 27.29],
            [79.05, 26.92],
            [80.36, 26.58],
            [80.3, 26.31],
            [78.99, 26.65],
            [78.37, 27.02],
            [77.95, 27.04],
            [77.95, 27.31],
          ],
        ],
      },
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

export default function AdminControlTowerPage() {
  const [data, setData] = useState<ControlTowerData | null>(null);
  const [drivers, setDrivers] = useState<DriverQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const handleKycDecision = async (driverId: number, status: "VERIFIED" | "REJECTED") => {
    setError(null);
    setNotice(null);
    if (isMockMode()) {
      setDrivers((prev) =>
        prev.map((d) => (d.driver_id === driverId ? { ...d, kyc_status: status } : d))
      );
      setNotice(`Demo: Driver #${driverId} marked ${status}.`);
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
    }
  };

  const handleReleaseConsignment = async (consignmentId: number) => {
    setError(null);
    setNotice(null);
    if (isMockMode()) {
      setNotice(`Demo: Consignment #${consignmentId} released back to CREATED.`);
      return;
    }
    try {
      await adminFetch(`/api/v1/admin/consignments/${consignmentId}/reassign`, {
        method: "POST",
        body: JSON.stringify({ new_trip_id: null, reason: "Ops Control Tower release" }),
      });
      setNotice(`Consignment #${consignmentId} released back to CREATED.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not release consignment.");
    }
  };

  const handleUnlockOtp = async (consignmentId: number) => {
    setError(null);
    setNotice(null);
    if (isMockMode()) {
      setNotice(`Demo: OTP lock cleared for consignment #${consignmentId}.`);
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
    }
  };

  return (
    <RoleGate allow={["ADMIN"]}>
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
              className="inline-flex items-center gap-2 rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-bold shadow-xs hover:bg-neutral-50 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
              {notice}
            </div>
          )}

          {data && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
                <p className="text-xs font-semibold uppercase text-neutral-500">Active Trips</p>
                <p className="mt-2 flex items-center gap-2 text-2xl font-extrabold tabular-nums">
                  <Truck className="h-5 w-5 text-[#F5C400]" />
                  {data.metrics.active_trips}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
                <p className="text-xs font-semibold uppercase text-neutral-500">Total Consignments</p>
                <p className="mt-2 text-2xl font-extrabold tabular-nums">
                  {data.metrics.total_consignments}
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
            <div className="mb-3 flex items-center justify-between">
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
              <h2 className="text-lg font-bold">Driver KYC Approval Queue</h2>
              <div className="mt-4 space-y-3">
                {drivers.length === 0 ? (
                  <p className="text-sm text-neutral-500">No driver profiles registered yet.</p>
                ) : (
                  drivers.map((d) => (
                    <div
                      key={d.driver_id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] p-3.5"
                    >
                      <div>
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
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleKycDecision(d.driver_id, "VERIFIED")}
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Verify
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleKycDecision(d.driver_id, "REJECTED")}
                          className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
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
              <h2 className="text-lg font-bold">Consignment Overrides &amp; OTP Unlocks</h2>
              <div className="mt-4 space-y-3">
                {!data || data.consignments.length === 0 ? (
                  <p className="text-sm text-neutral-500">No consignments booked yet.</p>
                ) : (
                  data.consignments.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] p-3.5"
                    >
                      <div>
                        <p className="font-bold">
                          #{c.id} {c.title}
                        </p>
                        <p className="text-xs text-neutral-600">
                          {c.status} • Trip #{c.assigned_trip_id ?? "Unassigned"} • ₹{c.offered_rate}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {c.assigned_trip_id != null &&
                          c.status !== "DELIVERED" &&
                          c.status !== "SETTLED" && (
                            <button
                              type="button"
                              onClick={() => void handleReleaseConsignment(c.id)}
                              className="inline-flex items-center gap-1 rounded-full border border-[#111111] px-3 py-1.5 text-xs font-bold hover:bg-[#F5C400] cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Release Load
                            </button>
                          )}
                        {c.otp_failed_attempts > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleUnlockOtp(c.id)}
                            className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 cursor-pointer"
                          >
                            <Unlock className="h-3.5 w-3.5" />
                            Unlock OTP ({c.otp_failed_attempts})
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </main>
      </div>
    </RoleGate>
  );
}

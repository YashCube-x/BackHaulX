"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Truck } from "lucide-react";
import { RoleGate } from "@/components/auth/RoleGate";
import { clearAuthSession, getAccessToken, getStoredUser, type AuthUser } from "@/lib/api";
import { ADMIN_PAGES, AdminSidebar, NAV } from "../AdminSidebar";
import { DriverKycPanel, type DriverQueueItem } from "../DriverKycPanel";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

async function adminGet<T>(path: string): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload?.message || `Request failed (${res.status})`);
  return payload as T;
}

async function adminSend(path: string, method: string, body: unknown): Promise<void> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new Error(payload?.message || `Request failed (${res.status})`);
  }
}

export default function AdminKycPage() {
  return (
    <RoleGate allow={["ADMIN"]}>
      <KycView />
    </RoleGate>
  );
}

function KycView() {
  const router = useRouter();
  const [me, setMe] = useState<AuthUser | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read browser-only storage after hydration
    setMe(getStoredUser());
  }, []);
  const goTo = (id: string) => {
    if (id === "driver-kyc") return;
    router.push(id in ADMIN_PAGES ? ADMIN_PAGES[id] : `/admin#${id}`);
  };
  const logout = () => {
    clearAuthSession();
    router.push("/login");
  };
  const [drivers, setDrivers] = useState<DriverQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      setDrivers(await adminGet<DriverQueueItem[]>("/api/v1/admin/drivers"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load drivers.");
    } finally {
      setLoading(false);
    }
  }, []);

  const decide = async (driverId: number, status: "VERIFIED" | "REJECTED") => {
    setError(null);
    setNotice(null);
    const previous = drivers;
    setDrivers((p) => p.map((d) => (d.driver_id === driverId ? { ...d, kyc_status: status } : d)));
    setBusyKey(`kyc-${driverId}`);
    try {
      await adminSend(`/api/v1/admin/drivers/${driverId}/kyc`, "PATCH", { status });
      setNotice(`Driver #${driverId} KYC updated to ${status}.`);
    } catch (e) {
      setDrivers(previous);
      setError(e instanceof Error ? e.message : "Could not update KYC status.");
    } finally {
      setBusyKey(null);
    }
  };

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, 10000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(poll);
    };
  }, [load]);

  const pending = drivers.filter((d) => d.kyc_status === "PENDING").length;

  return (
    <div className="min-h-screen bg-[#FAFAF7] text-[#111111]">
      <AdminSidebar active="driver-kyc" onNavigate={goTo} pendingKyc={pending} me={me} onLogout={logout} />
      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-[#FAFAF7]/95">
          <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-[5px] bg-[#F5C400] lg:hidden">
                <Truck className="h-4 w-4" />
              </span>
              <h1 className="font-display text-xl font-extrabold tracking-tight">Driver KYC</h1>
              <span className="hidden text-xs font-semibold text-neutral-500 sm:inline">Ops Control Tower</span>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-[5px] bg-[#111111] px-3 py-1.5 text-xs font-bold text-[#F5C400]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
            </button>
          </div>
          <nav className="flex gap-1.5 overflow-x-auto px-4 pb-2 lg:hidden" aria-label="Admin sections">
            {NAV.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => goTo(n.id)}
                className={`shrink-0 rounded-[5px] px-3 py-1.5 text-xs font-bold ${
                  n.id === "driver-kyc" ? "bg-[#111111] text-[#F5C400]" : "border border-[#E2E8F0] bg-white text-neutral-700"
                }`}
              >
                {n.label}
              </button>
            ))}
          </nav>
        </header>

      <main className="space-y-4 px-4 py-6 sm:px-6 lg:px-8">
        {error && (
          <div role="alert" className="mb-4 rounded-[5px] border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className="rounded-[5px] border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            {notice}
          </div>
        )}
        <DriverKycPanel drivers={drivers} loading={loading && drivers.length === 0} busyKey={busyKey} onDecision={decide} />
      </main>
      </div>
    </div>
  );
}

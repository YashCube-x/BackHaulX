"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Truck } from "lucide-react";
import { RoleGate } from "@/components/auth/RoleGate";
import { clearAuthSession, getAccessToken, getStoredUser, type AuthUser } from "@/lib/api";
import { ADMIN_PAGES, AdminSidebar, NAV } from "../AdminSidebar";
import { StaffPanel } from "../StaffPanel";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export default function AdminStaffPage() {
  return (
    <RoleGate allow={["ADMIN"]}>
      <StaffView />
    </RoleGate>
  );
}

function StaffView() {
  const router = useRouter();
  const [me, setMe] = useState<AuthUser | null>(null);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read browser-only storage after hydration
    setMe(getStoredUser());
  }, []);

  // Only for the sidebar's pending-KYC badge.
  const loadPending = useCallback(async () => {
    try {
      const token = getAccessToken();
      const res = await fetch(`${API_BASE}/api/v1/admin/drivers`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return;
      const d = (await res.json()) as { kyc_status: string }[];
      setPending(d.filter((x) => x.kyc_status === "PENDING").length);
    } catch {
      /* badge only */
    }
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => void loadPending(), 0);
    return () => window.clearTimeout(t);
  }, [loadPending]);

  const goTo = (id: string) => {
    if (id === "staff") return;
    router.push(id in ADMIN_PAGES ? ADMIN_PAGES[id] : `/admin#${id}`);
  };
  const logout = () => {
    clearAuthSession();
    router.push("/login?as=staff");
  };

  return (
    <div className="min-h-screen bg-[#FAFAF7] text-[#111111]">
      <AdminSidebar active="staff" onNavigate={goTo} pendingKyc={pending} me={me} onLogout={logout} />
      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-[#FAFAF7]/95">
          <div className="flex items-center gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <span className="flex h-7 w-7 items-center justify-center rounded-[5px] bg-[#F5C400] lg:hidden">
              <Truck className="h-4 w-4" />
            </span>
            <h1 className="font-display text-xl font-extrabold tracking-tight">Staff Accounts</h1>
            <span className="hidden text-xs font-semibold text-neutral-500 sm:inline">Ops Control Tower</span>
          </div>
          <nav className="flex gap-1.5 overflow-x-auto px-4 pb-2 lg:hidden" aria-label="Admin sections">
            {NAV.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => goTo(n.id)}
                className={`shrink-0 rounded-[5px] px-3 py-1.5 text-xs font-bold ${
                  n.id === "staff" ? "bg-[#111111] text-[#F5C400]" : "border border-[#E2E8F0] bg-white text-neutral-700"
                }`}
              >
                {n.label}
              </button>
            ))}
          </nav>
        </header>
        <main className="px-4 py-6 sm:px-6 lg:px-8">
          <StaffPanel />
        </main>
      </div>
    </div>
  );
}

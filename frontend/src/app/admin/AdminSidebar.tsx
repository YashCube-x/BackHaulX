"use client";

import {
  IdCard,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Package,
  ShieldAlert,
  Truck,
  UserCog,
} from "lucide-react";
import { useState } from "react";
import type { AuthUser } from "@/lib/api";
import { ConfirmLogout } from "@/components/ConfirmLogout";

/** Sections that live on their own page (the rest scroll within /admin). */
export const ADMIN_PAGES: Record<string, string> = {
  trips: "/admin/trips",
  "driver-kyc": "/admin/driver-kyc",
  disputes: "/admin/disputes",
  staff: "/admin/staff",
};

export const NAV = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "live-map", label: "Live Map", icon: MapIcon },
  { id: "trips", label: "Trips", icon: Truck },
  { id: "driver-kyc", label: "Driver KYC", icon: IdCard },
  { id: "consignments", label: "Consignments", icon: Package },
  { id: "disputes", label: "Disputes & Audit", icon: ShieldAlert },
  { id: "staff", label: "Staff Accounts", icon: UserCog },
] as const;

export function AdminSidebar({
  active, onNavigate, pendingKyc, me, onLogout,
}: {
  active: string;
  onNavigate: (id: string) => void;
  pendingKyc: number;
  me: AuthUser | null;
  onLogout: () => void;
}) {
  const [confirmOut, setConfirmOut] = useState(false);
  return (
    <>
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
        const on = active === n.id;
        return (
          <button
            key={n.id}
            type="button"
            onClick={() => onNavigate(n.id)}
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
        onClick={() => setConfirmOut(true)}
        className="mt-2 flex w-full items-center gap-2 rounded-[5px] px-3 py-2 text-sm font-semibold text-neutral-300 hover:bg-[#1A1A1A] hover:text-white cursor-pointer"
      >
        <LogOut className="h-4 w-4" /> Logout
      </button>
    </div>
  </aside>
    <ConfirmLogout open={confirmOut} onCancel={() => setConfirmOut(false)} onConfirm={() => { setConfirmOut(false); onLogout(); }} />
    </>
  );
}

/** Shared mobile header logout button opening ConfirmLogout before signing out. */
export function AdminMobileLogoutButton({ onLogout }: { onLogout: () => void }) {
  const [confirmOut, setConfirmOut] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setConfirmOut(true)}
        aria-label="Logout"
        className="inline-flex items-center rounded-[5px] border border-[#E2E8F0] bg-white p-2 hover:bg-neutral-50 cursor-pointer lg:hidden"
      >
        <LogOut className="h-4 w-4" />
      </button>
      <ConfirmLogout
        open={confirmOut}
        onCancel={() => setConfirmOut(false)}
        onConfirm={() => {
          setConfirmOut(false);
          onLogout();
        }}
      />
    </>
  );
}

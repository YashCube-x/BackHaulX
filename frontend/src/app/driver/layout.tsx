import type { Metadata } from "next";
import type { UserRole } from "@/lib/api";
import { RoleGate } from "@/components/auth/RoleGate";
import { DriverShell } from "@/components/driver/DriverShell";

export const metadata: Metadata = {
  title: "BackHaulX Driver",
  description: "Broadcast your empty return trip, plan truck load and get paid.",
};

// RoleGate renders a client-side "Checking sign-in…" placeholder until localStorage is
// read, so the pages below are intentionally not part of the prerendered shell.
export const instant = false;

const DRIVER_ONLY: UserRole[] = ["DRIVER"];

export default function DriverLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGate allow={DRIVER_ONLY}>
      <DriverShell>{children}</DriverShell>
    </RoleGate>
  );
}

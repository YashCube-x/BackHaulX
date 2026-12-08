import { Suspense } from "react";
import type { UserRole } from "@/lib/api";
import { RoleGate } from "@/components/auth/RoleGate";
import { ShipperPortalClient } from "@/components/ShipperPortalClient";

const SHIPPER_ROLES: UserRole[] = ["SELLER", "CUSTOMER"];

export default function ShipperPage() {
  return (
    <RoleGate allow={SHIPPER_ROLES}>
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12 text-sm text-slate-500">
          Loading MSME Shipper Portal...
        </div>
      }
    >
      <ShipperPortalClient />
    </Suspense>
    </RoleGate>
  );
}

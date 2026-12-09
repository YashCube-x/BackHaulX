import { Suspense } from "react";
import { ShipperPortalClient } from "@/components/ShipperPortalClient";

export default function ShipperPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12 text-sm text-slate-500">
          Loading MSME Shipper Portal...
        </div>
      }
    >
      <ShipperPortalClient />
    </Suspense>
  );
}

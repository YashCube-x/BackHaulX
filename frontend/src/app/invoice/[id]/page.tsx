"use client";

import { use, Suspense } from "react";
import { RoleGate } from "@/components/auth/RoleGate";
import { InvoiceView } from "@/components/invoice/InvoiceView";

function InvoiceById({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const parsed = Number(decodeURIComponent(id).trim());
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div role="alert" className="rounded-xl border border-[#DC2626]/30 bg-[#DC2626]/8 p-6 text-sm font-semibold text-[#991B1B]">
          Invalid consignment ID for invoice lookup. Provide a positive numeric ID (e.g. /invoice/1).
        </div>
      </div>
    );
  }
  return <InvoiceView consignmentId={parsed} />;
}

export default function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-neutral-500">Loading invoice…</div>}>
      <RoleGate allow={["SELLER", "CUSTOMER", "DRIVER", "ADMIN"]}>
        <InvoiceById params={params} />
      </RoleGate>
    </Suspense>
  );
}

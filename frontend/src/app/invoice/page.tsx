"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useState } from "react";
import { FileText, Search } from "lucide-react";
import { RoleGate } from "@/components/auth/RoleGate";
import { InvoiceView } from "@/components/invoice/InvoiceView";

function InvoiceIndexContent() {
  const router = useRouter();
  const sp = useSearchParams();
  const idParam = sp.get("id");
  const parsed = idParam ? Number(idParam.trim()) : NaN;
  const [inputId, setInputId] = useState(idParam ?? "");

  if (Number.isSafeInteger(parsed) && parsed > 0) {
    return <InvoiceView consignmentId={parsed} />;
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const num = Number(inputId.trim());
    if (Number.isSafeInteger(num) && num > 0) {
      router.push(`/invoice/${num}`);
    }
  };

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-lg flex-col justify-center px-4 py-12">
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs">
        <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold">
          <FileText className="h-6 w-6 text-[#F5C400]" />
          GST &amp; Trip Invoice Lookup
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          Enter a consignment ID to view and print its GST tax invoice.
        </p>
        <form onSubmit={submit} className="mt-5 flex gap-2">
          <label htmlFor="invoice-id-input" className="sr-only">
            Consignment ID
          </label>
          <input
            id="invoice-id-input"
            type="number"
            min={1}
            required
            value={inputId}
            onChange={(e) => setInputId(e.target.value)}
            placeholder="Consignment ID (e.g. 1)"
            className="h-12 flex-1 rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-3.5 font-mono text-sm font-semibold outline-none focus:border-[#111111] focus:bg-white focus:ring-2 focus:ring-[#F5C400]"
          />
          <button
            type="submit"
            className="inline-flex h-12 items-center gap-1.5 rounded-xl bg-[#111111] px-5 text-sm font-bold text-[#F5C400] hover:bg-black cursor-pointer"
          >
            <Search className="h-4 w-4" />
            Open
          </button>
        </form>
      </div>
    </main>
  );
}

export default function InvoiceIndexPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-neutral-500">Loading…</div>}>
      <RoleGate allow={["SELLER", "CUSTOMER", "DRIVER", "ADMIN"]}>
        <InvoiceIndexContent />
      </RoleGate>
    </Suspense>
  );
}

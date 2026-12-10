"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FileText,
  MapPin,
  Package,
  Printer,
  RefreshCw,
  Truck,
} from "lucide-react";
import { ApiError, getStoredUser } from "@/lib/api";
import { homeFor } from "@/lib/roles";
import {
  fetchConsignmentInvoice,
  resolvePodPhotoHref,
  type ConsignmentInvoice,
} from "./invoiceApi";

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function InvoiceView({ consignmentId }: { consignmentId: number }) {
  const [invoice, setInvoice] = useState<ConsignmentInvoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [backHref, setBackHref] = useState("/");

  useEffect(() => {
    const user = getStoredUser();
    if (user) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read browser-only storage after hydration
      setBackHref(homeFor(user.role));
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchConsignmentInvoice(consignmentId);
      setInvoice(data);
    } catch (err) {
      if (err instanceof ApiError) {
        setError({ code: err.error_code, message: err.message });
      } else {
        setError({
          code: "UNKNOWN_ERROR",
          message: err instanceof Error ? err.message : "Could not load invoice.",
        });
      }
      setInvoice(null);
    } finally {
      setLoading(false);
    }
  }, [consignmentId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const podHref = resolvePodPhotoHref(invoice?.pod_photo_url ?? null);
  const gstPct = invoice?.gst_rate_pct ?? 18;
  const halfGstLabel = `${Number((gstPct / 2).toFixed(2))}%`;

  return (
    <div className="min-h-screen bg-[#FAFAF7] text-[#111111] print:bg-white">
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 print:max-w-none print:p-0">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link
            href={backHref}
            className="inline-flex min-h-10 items-center gap-1.5 text-sm font-bold text-[#111111] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Dashboard
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-[5px] border border-[#E2E8F0] bg-white px-3 text-xs font-bold hover:bg-neutral-50 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <button
              type="button"
              disabled={!invoice}
              onClick={() => window.print()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-[5px] bg-[#111111] px-4 text-xs font-bold text-[#F5C400] hover:bg-black cursor-pointer disabled:opacity-40"
            >
              <Printer className="h-4 w-4" />
              Print / Save PDF
            </button>
          </div>
        </div>

        {loading ? (
          <div role="status" className="rounded-xl border border-[#E2E8F0] bg-white p-8 text-center text-sm text-neutral-500">
            Loading GST Tax Invoice for consignment #{consignmentId}…
          </div>
        ) : error ? (
          <div role="alert" className="rounded-xl border border-[#DC2626]/30 bg-[#DC2626]/8 p-6">
            <p className="font-mono text-xs font-bold uppercase text-[#991B1B]">{error.code}</p>
            <h1 className="mt-1 font-display text-xl font-bold text-[#991B1B]">
              {error.code === "FORBIDDEN"
                ? "Access denied to this invoice"
                : error.code === "CONSIGNMENT_NOT_FOUND"
                  ? "Invoice not found"
                  : "Unable to load invoice"}
            </h1>
            <p className="mt-1 text-sm text-[#991B1B]">{error.message}</p>
          </div>
        ) : invoice ? (
          <article className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs sm:p-8 print:rounded-none print:border-0 print:p-4 print:shadow-none">
            <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E8F0] pb-6">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F5C400] text-[#111111]">
                    <Truck className="h-5 w-5 stroke-[2.25]" />
                  </span>
                  <span className="font-display text-xl font-extrabold tracking-tight">
                    BackHaul<span className="ml-0.5 rounded bg-[#F5C400] px-1 text-sm font-black">X</span>
                  </span>
                </div>
                <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">
                  Tax Invoice &amp; Trip Settlement Summary
                </p>
              </div>

              <div className="text-left sm:text-right">
                <p className="inline-flex items-center gap-1.5 font-mono text-base font-extrabold">
                  <FileText className="h-4 w-4 text-[#F5C400]" />
                  {invoice.invoice_number}
                </p>
                <p className="mt-1 font-mono text-xs text-neutral-600">SAC Code: {invoice.sac_code}</p>
                <p className="mt-0.5 text-xs text-neutral-500">Issued: {formatDate(invoice.issued_at)}</p>
              </div>
            </header>

            <section className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] p-4">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-neutral-500">
                  <Package className="h-3.5 w-3.5" /> Consignment
                </p>
                <p className="mt-1 font-bold">{invoice.title}</p>
                <p className="mt-1 font-mono text-xs text-neutral-600">
                  ID #{invoice.consignment_id}
                  {invoice.tracking_code ? ` • ${invoice.tracking_code}` : ""}
                  {invoice.trip_id != null ? ` • Trip #${invoice.trip_id}` : ""}
                </p>
                <p className="mt-1 text-xs text-neutral-600">Weight: {invoice.weight_kg.toLocaleString("en-IN")} kg</p>
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] p-4">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-neutral-500">
                  <MapPin className="h-3.5 w-3.5" /> Corridor &amp; Status
                </p>
                <p className="mt-1 text-sm font-bold">
                  {invoice.pickup_name} <span className="text-neutral-400">→</span> {invoice.dropoff_name}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <span className="rounded-[5px] bg-[#FFF6CC] px-2 py-0.5 font-mono text-[11px] font-bold">
                    {invoice.status}
                  </span>
                  <span className="rounded-[5px] bg-emerald-100 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-800">
                    {invoice.settlement_status}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-neutral-500">Delivered: {formatDate(invoice.delivered_at)}</p>
              </div>
            </section>

            <section className="mt-6">
              <h2 className="text-xs font-bold uppercase tracking-wide text-neutral-500">
                Freight &amp; GST Summary (SAC {invoice.sac_code})
              </h2>
              <div className="mt-2 overflow-hidden rounded-xl border border-[#E2E8F0]">
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-[#E2E8F0]">
                    <tr>
                      <td className="px-4 py-3 text-neutral-600">Taxable Freight Value</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">{formatInr(invoice.taxable_amount_inr)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 text-neutral-600">CGST ({halfGstLabel})</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">{formatInr(invoice.cgst_9_pct_inr)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 text-neutral-600">SGST ({halfGstLabel})</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">{formatInr(invoice.sgst_9_pct_inr)}</td>
                    </tr>
                    <tr className="bg-[#FAFAF7]">
                      <td className="px-4 py-3.5 font-extrabold">Total Invoice Amount</td>
                      <td className="px-4 py-3.5 text-right font-mono text-lg font-black">{formatInr(invoice.total_invoice_inr)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-[#E2E8F0] p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-neutral-500">Market FTL Benchmark</p>
                  <p className="mt-1 font-mono text-base font-bold text-neutral-500 line-through">
                    {formatInr(invoice.market_benchmark_inr)}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
                  <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" /> BackHaulX Pooled Savings
                  </p>
                  <p className="mt-1 font-mono text-base font-extrabold text-emerald-800">
                    {formatInr(invoice.savings_inr)}
                  </p>
                </div>
              </div>
            </section>

            {podHref && (
              <section className="mt-6 border-t border-[#E2E8F0] pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs font-bold uppercase tracking-wide text-neutral-500">
                    Electronic Proof of Delivery (e-PoD)
                  </h2>
                  <a
                    href={podHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 underline print:hidden"
                  >
                    Open full e-PoD <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="mt-3 overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element -- external/signed backend upload URL */}
                  <img
                    src={podHref}
                    alt={`Proof of delivery for consignment #${invoice.consignment_id}`}
                    className="max-h-64 w-full rounded-lg object-contain"
                  />
                </div>
              </section>
            )}
          </article>
        ) : null}
      </div>
    </div>
  );
}

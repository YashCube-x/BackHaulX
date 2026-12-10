"use client";

import { memo, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CheckCircle2, ExternalLink, XCircle } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export interface DriverQueueItem {
  driver_id: number;
  name: string;
  phone: string;
  email: string;
  kyc_status: "PENDING" | "VERIFIED" | "REJECTED";
  license_no: string | null;
  vehicle_reg: string | null;
  vehicle_model: string | null;
  capacity_kg: number | null;
  capacity_cbm?: number;
  reliability_score?: number;
  rating_count?: number;
  completed_trips_count?: number;
  doc_url: string | null;
}

function resolveDocHref(docUrl: string): string {
  if (docUrl.startsWith("http://") || docUrl.startsWith("https://")) return docUrl;
  return `${API_BASE}${docUrl.startsWith("/") ? "" : "/"}${docUrl}`;
}

export const DriverKycPanel = memo(function DriverKycPanel({
  drivers, loading, busyKey, onDecision,
}: {
  drivers: DriverQueueItem[];
  loading: boolean;
  busyKey: string | null;
  onDecision: (driverId: number, status: "VERIFIED" | "REJECTED") => void | Promise<void>;
}) {
  const reduce = useReducedMotion();
  const fade = reduce ? { duration: 0 } : { duration: 0.18, ease: [0.22, 1, 0.36, 1] as const };
  const [kycFilter, setKycFilter] = useState<"ALL" | "PENDING" | "VERIFIED" | "REJECTED">("ALL");
  const filteredDrivers = useMemo(
    () => (kycFilter === "ALL" ? drivers : drivers.filter((d) => d.kyc_status === kycFilter)),
    [drivers, kycFilter]
  );
  return (
      <section aria-labelledby="kyc-h" className="rounded-[5px] border border-[#E2E8F0] bg-white p-5 ">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="kyc-h" className="text-lg font-bold">Driver KYC Approval Queue</h2>
          <div className="flex gap-1 rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] p-1">
            {(["ALL", "PENDING", "VERIFIED", "REJECTED"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setKycFilter(tab)}
                className={`relative rounded-[5px] px-2.5 py-1 text-[11px] font-bold cursor-pointer transition-colors duration-150 ${
                  kycFilter === tab ? "text-[#F5C400]" : "text-neutral-600 hover:text-[#111111]"
                }`}
              >
                {kycFilter === tab && (
                  <motion.span
                    layoutId="kyc-tab-pill"
                    className="absolute inset-0 rounded-[5px] bg-[#111111]"
                    transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 36 }}
                  />
                )}
                <span className="relative">{tab}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="mt-4 space-y-3">
          {loading && drivers.length === 0 ? (
            <p className="text-sm text-neutral-500">Loading driver profiles...</p>
          ) : (
            <AnimatePresence mode="popLayout" initial={false}>
              {filteredDrivers.length === 0 ? (
                <motion.p
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={fade}
                  className="text-sm text-neutral-500"
                >
                  No drivers match this filter.
                </motion.p>
              ) : (
                filteredDrivers.map((d) => (
                  <motion.div
                    key={d.driver_id}
                    layout={reduce ? false : "position"}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={fade}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[5px] border border-[#E2E8F0] p-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">
                        {d.name}{" "}
                        <span
                          className={`ml-2 rounded-[5px] px-2 py-0.5 text-[11px] font-bold transition-colors duration-200 ${
                            d.kyc_status === "VERIFIED"
                              ? "bg-emerald-100 text-emerald-800"
                              : d.kyc_status === "REJECTED"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-neutral-100"
                          }`}
                        >
                          {d.kyc_status}
                        </span>
                      </p>
                      <p className="text-xs text-neutral-600">
                        {d.vehicle_reg ?? "No vehicle"} • DL: {d.license_no ?? "Not submitted"} •{" "}
                        {d.capacity_kg ? `${d.capacity_kg} kg` : "—"}
                        {d.capacity_cbm ? ` • ${d.capacity_cbm} m³` : ""}
                        {d.reliability_score != null ? ` • ★ ${d.reliability_score.toFixed(1)}` : ""}
                      </p>
                      {d.doc_url && (
                        <a
                          href={resolveDocHref(d.doc_url)}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 underline"
                        >
                          View KYC document <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <AnimatePresence mode="wait" initial={false}>
                        {d.kyc_status === "VERIFIED" ? (
                          <motion.span
                            key="verified"
                            initial={{ opacity: 0, scale: 0.85 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.9 }}
                            transition={fade}
                            className="inline-flex items-center gap-1 rounded-[5px] border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Verified
                          </motion.span>
                        ) : (
                          <motion.button
                            key="verify"
                            type="button"
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.9 }}
                            transition={fade}
                            whileTap={reduce ? undefined : { scale: 0.96 }}
                            disabled={busyKey === `kyc-${d.driver_id}`}
                            onClick={() => void onDecision(d.driver_id, "VERIFIED")}
                            className="inline-flex items-center gap-1 rounded-[5px] bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Verify
                          </motion.button>
                        )}
                      </AnimatePresence>
                      <AnimatePresence mode="wait" initial={false}>
                        {d.kyc_status === "REJECTED" ? (
                          <motion.span
                            key="rejected"
                            initial={{ opacity: 0, scale: 0.85 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.9 }}
                            transition={fade}
                            className="inline-flex items-center gap-1 rounded-[5px] border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Rejected
                          </motion.span>
                        ) : (
                          <motion.button
                            key="reject"
                            type="button"
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.9 }}
                            transition={fade}
                            whileTap={reduce ? undefined : { scale: 0.96 }}
                            disabled={busyKey === `kyc-${d.driver_id}`}
                            onClick={() => void onDecision(d.driver_id, "REJECTED")}
                            className="inline-flex items-center gap-1 rounded-[5px] border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject
                          </motion.button>
                        )}
                      </AnimatePresence>
                    </div>
                  </motion.div>
                ))
              )}
            </AnimatePresence>
          )}
        </div>
      </section>
  );
});

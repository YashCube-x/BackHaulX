"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ExternalLink, RefreshCw, ShieldAlert, Truck } from "lucide-react";
import { RoleGate } from "@/components/auth/RoleGate";
import { getStoredUser, type AuthUser } from "@/lib/api";
import { adminFetch, adminLogout } from "../adminApi";
import { ADMIN_PAGES, AdminMobileLogoutButton, AdminSidebar, NAV } from "../AdminSidebar";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

interface AdminDisputeItem {
  id: number;
  consignment_id: number;
  tracking_code: string | null;
  consignment_title: string | null;
  offered_rate: number | null;
  settlement_status: string | null;
  raised_by_name: string | null;
  reason: string;
  description: string;
  evidence_url: string | null;
  pod_photo_url: string | null;
  status: string;
  resolution_notes: string | null;
  created_at: string;
}

interface AuditLogItem {
  id: number;
  actor_name: string | null;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  details: Record<string, unknown>;
  created_at: string;
}

function resolveHref(url: string): string {
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  return `${API_BASE}${url.startsWith("/") ? "" : "/"}${url}`;
}

export default function AdminDisputesPage() {
  return (
    <RoleGate allow={["ADMIN"]}>
      <DisputesView />
    </RoleGate>
  );
}

function DisputesView() {
  const router = useRouter();
  const [me, setMe] = useState<AuthUser | null>(null);
  const [disputes, setDisputes] = useState<AdminDisputeItem[]>([]);
  const [audits, setAudits] = useState<AuditLogItem[]>([]);
  const [pendingKyc, setPendingKyc] = useState(0);
  const [notesById, setNotesById] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read browser-only storage after hydration
    setMe(getStoredUser());
  }, []);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const [d, a, drv] = await Promise.all([
        adminFetch<AdminDisputeItem[]>("/api/v1/admin/disputes"),
        adminFetch<AuditLogItem[]>("/api/v1/admin/audit-logs?limit=50"),
        adminFetch<{ kyc_status: string }[]>("/api/v1/admin/drivers"),
      ]);
      setDisputes(d);
      setAudits(a);
      setPendingKyc(drv.filter((x) => x.kyc_status === "PENDING").length);
      setError(null);
    } catch (e) {
      if (!quiet) setError(e instanceof Error ? e.message : "Could not load disputes.");
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const goTo = (id: string) => {
    if (id === "disputes") return;
    router.push(id in ADMIN_PAGES ? ADMIN_PAGES[id] : `/admin#${id}`);
  };

  const logout = async () => {
    await adminLogout();
    router.push("/login?as=staff");
  };

  const resolve = async (id: number, status: "RESOLVED_REFUND" | "RESOLVED_RELEASE") => {
    setError(null);
    setNotice(null);
    setBusyId(id);
    const notes = (notesById[id] ?? "").trim() || `Adjudicated as ${status}`;
    try {
      await adminFetch(`/api/v1/admin/disputes/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status, resolution_notes: notes }),
      });
      setNotice(`Dispute #${id} updated to ${status}.`);
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not resolve dispute.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAF7] text-[#111111]">
      <AdminSidebar active="disputes" onNavigate={goTo} pendingKyc={pendingKyc} me={me} onLogout={logout} />
      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-[#FAFAF7]/95">
          <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-[5px] bg-[#F5C400] lg:hidden">
                <Truck className="h-4 w-4" />
              </span>
              <h1 className="font-display text-xl font-extrabold tracking-tight">Disputes &amp; Audit Log</h1>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void load()}
                className="inline-flex items-center gap-1.5 rounded-[5px] bg-[#111111] px-3 py-1.5 text-xs font-bold text-[#F5C400]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
              </button>
              <AdminMobileLogoutButton onLogout={() => void logout()} />
            </div>
          </div>
          <nav className="flex gap-1.5 overflow-x-auto px-4 pb-2 lg:hidden" aria-label="Admin sections">
            {NAV.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => goTo(n.id)}
                className={`shrink-0 rounded-[5px] px-3 py-1.5 text-xs font-bold ${
                  n.id === "disputes" ? "bg-[#111111] text-[#F5C400]" : "border border-[#E2E8F0] bg-white text-neutral-700"
                }`}
              >
                {n.label}
              </button>
            ))}
          </nav>
        </header>

        <main className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
          {error && (
            <div role="alert" className="rounded-[5px] border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
              {error}
            </div>
          )}
          {notice && (
            <div role="status" className="rounded-[5px] border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
              {notice}
            </div>
          )}

          <section className="rounded-[5px] border border-[#E2E8F0] bg-white p-5">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <ShieldAlert className="h-5 w-5 text-[#F5C400]" /> Escrow Dispute Claims
            </h2>
            <div className="mt-4 space-y-3">
              {loading && disputes.length === 0 ? (
                <p className="text-sm text-neutral-500">Loading disputes...</p>
              ) : disputes.length === 0 ? (
                <p className="text-sm text-neutral-500">No dispute claims filed.</p>
              ) : (
                disputes.map((d) => {
                  const open = d.status === "OPEN" || d.status === "UNDER_REVIEW";
                  return (
                    <div key={d.id} className="rounded-[5px] border border-[#E2E8F0] p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold">
                          Dispute #{d.id} • {d.tracking_code ?? `#${d.consignment_id}`} ({d.consignment_title ?? "Consignment"})
                        </p>
                        <span className="rounded-[5px] bg-neutral-100 px-2 py-0.5 text-xs font-bold">
                          {d.status} • {d.reason}
                        </span>
                      </div>
                      <p className="text-sm text-neutral-700">{d.description}</p>
                      <div className="flex flex-wrap gap-3 text-xs text-neutral-600">
                        <span>Raised by: {d.raised_by_name ?? "Shipper"}</span>
                        {d.offered_rate != null && <span>Escrow: ₹{d.offered_rate} ({d.settlement_status})</span>}
                        {d.evidence_url && (
                          <a href={resolveHref(d.evidence_url)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-blue-700 underline">
                            Claim Evidence <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {d.pod_photo_url && (
                          <a href={resolveHref(d.pod_photo_url)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-blue-700 underline">
                            e-PoD Photo <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                      {open ? (
                        <div className="flex flex-wrap items-center gap-2 pt-2">
                          <input
                            type="text"
                            value={notesById[d.id] ?? ""}
                            onChange={(e) => setNotesById((p) => ({ ...p, [d.id]: e.target.value }))}
                            placeholder="Resolution notes..."
                            className="min-w-48 flex-1 rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={busyId === d.id}
                            onClick={() => void resolve(d.id, "RESOLVED_REFUND")}
                            className="rounded-[5px] bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                          >
                            Refund Shipper
                          </button>
                          <button
                            type="button"
                            disabled={busyId === d.id}
                            onClick={() => void resolve(d.id, "RESOLVED_RELEASE")}
                            className="rounded-[5px] bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                          >
                            Release to Driver
                          </button>
                        </div>
                      ) : (
                        d.resolution_notes && <p className="text-xs text-neutral-500">Notes: {d.resolution_notes}</p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="rounded-[5px] border border-[#E2E8F0] bg-white p-5">
            <h2 className="text-lg font-bold">Immutable Admin Audit Log</h2>
            <div className="mt-4 overflow-x-auto">
              {audits.length === 0 ? (
                <p className="text-sm text-neutral-500">No admin audit events recorded yet.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-neutral-500">
                      <th className="py-2 pr-3">Time</th>
                      <th className="py-2 pr-3">Actor</th>
                      <th className="py-2 pr-3">Action</th>
                      <th className="py-2 pr-3">Target</th>
                      <th className="py-2">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {audits.map((a) => (
                      <tr key={a.id} className="border-b border-[#E2E8F0]/60">
                        <td className="py-2 pr-3 font-mono text-[11px]">{new Date(a.created_at).toLocaleString("en-IN")}</td>
                        <td className="py-2 pr-3 font-semibold">{a.actor_name ?? "System"} ({a.actor_role})</td>
                        <td className="py-2 pr-3 font-mono font-bold">{a.action}</td>
                        <td className="py-2 pr-3">{a.target_type} #{a.target_id}</td>
                        <td className="py-2 font-mono text-[11px] text-neutral-600">{JSON.stringify(a.details)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}

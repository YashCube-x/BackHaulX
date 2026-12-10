"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  Box,
  Camera,
  ExternalLink,
  FileText,
  FlagTriangleRight,
  Lock,
  Star,
  X,
} from "lucide-react";
import {
  ApiError,
  api,
  assetUrl,
  type ConsignmentSummary,
  type Dispute,
  type DisputeReason,
} from "@/lib/api";
import { categoryLabel } from "./CargoFields";

const DISPUTABLE = new Set(["PICKED_UP", "IN_TRANSIT", "DELIVERED", "SETTLED"]);
const DELIVERED_STATUSES = new Set(["DELIVERED", "SETTLED"]);
const ACTIVE_DISPUTE = new Set(["OPEN", "UNDER_REVIEW"]);

const REASONS: { id: DisputeReason; label: string }[] = [
  { id: "DAMAGE", label: "Damaged goods" },
  { id: "SHORTAGE", label: "Items missing (shortage)" },
  { id: "WRONG_ITEM", label: "Wrong item delivered" },
  { id: "DELAY", label: "Delivery delayed" },
  { id: "OTHER", label: "Something else" },
];

const ratedKey = (id: number) => `bhx_rated_${id}`;

function statusTone(status: string) {
  if (ACTIVE_DISPUTE.has(status)) return "bg-amber-100 text-amber-800";
  if (status === "RESOLVED_REFUND") return "bg-sky-100 text-sky-800";
  return "bg-emerald-100 text-emerald-800";
}
const statusText = (s: string) => s.replace(/_/g, " ").toLowerCase();

/** Badges + dispute / rating actions for one booked load card. */
export function LoadActions({
  item,
  disputes,
  disputesAvailable,
  onChanged,
}: {
  item: ConsignmentSummary;
  disputes: Dispute[];
  disputesAvailable: boolean;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [podOpen, setPodOpen] = useState(false);
  const [rated, setRated] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read browser-only storage after hydration
    setRated(typeof window !== "undefined" && window.localStorage.getItem(ratedKey(item.id)) === "1");
  }, [item.id]);

  const active = disputes.find((d) => ACTIVE_DISPUTE.has(d.status));
  const latest = disputes[0];
  const isDelivered = DELIVERED_STATUSES.has(item.status);
  const canDispute = disputesAvailable && DISPUTABLE.has(item.status) && !active;
  const canRate = disputesAvailable && isDelivered && !rated;
  const hasSize = item.volume_cbm != null && item.volume_cbm > 0;
  const hasCategory = item.cargo_category && item.cargo_category !== "GENERAL";

  const podUrl = isDelivered ? item.pod_photo_url : null;

  if (!hasSize && !hasCategory && !isDelivered && !latest && !canDispute && !canRate) return null;

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-3">
      {hasSize && (
        <span className="inline-flex items-center gap-1 rounded-[5px] bg-[#FAFAF7] px-2 py-1 font-mono text-[11px] font-bold ring-1 ring-[#E2E8F0]">
          <Box className="h-3 w-3" /> {Number(item.volume_cbm).toFixed(2)} m³
        </span>
      )}
      {hasCategory && (
        <span className="rounded-[5px] bg-[#FFF6CC] px-2 py-1 text-[11px] font-bold">{categoryLabel(item.cargo_category)}</span>
      )}
      {active && (
        <span className="inline-flex items-center gap-1 rounded-[5px] bg-amber-100 px-2 py-1 text-[11px] font-bold text-amber-800">
          <Lock className="h-3 w-3" /> Payment on hold
        </span>
      )}
      {latest && (
        <span className={`rounded-[5px] px-2 py-1 text-[11px] font-bold capitalize ${statusTone(latest.status)}`} title={latest.resolution_notes ?? undefined}>
          Dispute {statusText(latest.status)}
        </span>
      )}

      <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
        {podUrl && (
          <button
            type="button"
            onClick={() => setPodOpen(true)}
            className="inline-flex min-h-9 items-center gap-1 rounded-[5px] border border-[#E2E8F0] bg-white px-2.5 text-xs font-bold hover:bg-[#FAFAF7]"
          >
            <Camera className="h-3.5 w-3.5" /> View e-PoD photo
          </button>
        )}
        {isDelivered && (
          <Link
            href={`/invoice/${item.id}`}
            className="inline-flex min-h-9 items-center gap-1 rounded-[5px] border border-[#E2E8F0] bg-white px-2.5 text-xs font-bold text-[#111111] hover:bg-[#FAFAF7]"
          >
            <FileText className="h-3.5 w-3.5" /> View Invoice
          </Link>
        )}
        {canRate && <RateWidget id={item.id} onDone={() => { setRated(true); onChanged(); }} onAlready={() => setRated(true)} />}
        {canDispute && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex min-h-9 items-center gap-1 rounded-[5px] border border-[#DC2626]/40 px-2.5 text-xs font-bold text-[#B91C1C] hover:bg-[#DC2626]/5"
          >
            <FlagTriangleRight className="h-3.5 w-3.5" /> Report issue
          </button>
        )}
      </span>

      {podUrl && (
        <PodPreviewDialog
          item={item}
          podUrl={assetUrl(podUrl)}
          open={podOpen}
          onClose={() => setPodOpen(false)}
        />
      )}
      <DisputeDialog item={item} open={open} onClose={() => setOpen(false)} onDone={() => { setOpen(false); onChanged(); }} />
    </div>
  );
}

function RateWidget({ id, onDone, onAlready }: { id: number; onDone: () => void; onAlready: () => void }) {
  const [score, setScore] = useState(0);
  const [hover, setHover] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const send = async (n: number) => {
    setScore(n);
    setBusy(true);
    setErr(null);
    try {
      await api.rateDriver(id, { score: n });
      window.localStorage.setItem(ratedKey(id), "1");
      onDone();
    } catch (e) {
      if (e instanceof ApiError && e.error_code === "ALREADY_RATED") {
        window.localStorage.setItem(ratedKey(id), "1");
        onAlready();
      } else {
        setErr(e instanceof ApiError ? e.message : "Could not save rating.");
        setScore(0);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-col items-end">
      <span className="inline-flex items-center gap-0.5" role="group" aria-label="Rate the driver">
        <span className="mr-1 text-[11px] font-bold text-slate-500">Rate driver</span>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            disabled={busy}
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            onMouseEnter={() => setHover(n)}
            onMouseLeave={() => setHover(0)}
            onClick={() => void send(n)}
            className="p-0.5 disabled:opacity-50"
          >
            <Star className={`h-5 w-5 ${(hover || score) >= n ? "fill-[#F5C400] text-[#F5C400]" : "text-slate-300"}`} />
          </button>
        ))}
      </span>
      {err && <span role="alert" className="text-[11px] text-[#B91C1C]">{err}</span>}
    </span>
  );
}

function PortalModal({
  open,
  busy = false,
  onClose,
  children,
}: {
  open: boolean;
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only mount gate for the portal
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => !busy && onClose()}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

function PodPreviewDialog({
  item,
  podUrl,
  open,
  onClose,
}: {
  item: ConsignmentSummary;
  podUrl: string;
  open: boolean;
  onClose: () => void;
}) {
  const [imgError, setImgError] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset error state when reopening modal
    setImgError(false);
    closeRef.current?.focus();
  }, [open, podUrl]);

  return (
    <PortalModal open={open} onClose={onClose}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pod-preview-title"
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 12, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8 }}
        transition={{ duration: 0.18 }}
        className="w-full max-w-lg rounded-[10px] bg-white p-5 text-[#111111] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="pod-preview-title" className="text-base font-extrabold">Delivery e-PoD photo</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {item.tracking_code ?? `#${item.id}`} · {item.title}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-[5px] p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 overflow-hidden rounded-[8px] border border-[#E2E8F0] bg-[#FAFAF7] p-2">
          {imgError ? (
            <p role="alert" className="px-3 py-8 text-center text-xs font-medium text-slate-600">
              Unable to preview the e-PoD image inline. Use &ldquo;Open full image&rdquo; below to view it directly.
            </p>
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element -- external/signed backend upload URL */
            <img
              src={podUrl}
              alt={`Delivery e-PoD photo for ${item.tracking_code ?? `consignment #${item.id}`}`}
              onError={() => setImgError(true)}
              className="max-h-[60vh] w-full rounded-[6px] object-contain"
            />
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <a
            href={podUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-[5px] border border-[#E2E8F0] bg-white px-3.5 text-xs font-bold text-[#111111] hover:bg-[#FAFAF7]"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Open full image
          </a>
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 rounded-[5px] bg-[#111111] px-4 text-xs font-bold text-[#F5C400]"
          >
            Close
          </button>
        </div>
      </motion.div>
    </PortalModal>
  );
}

function DisputeDialog({
  item, open, onClose, onDone,
}: { item: ConsignmentSummary; open: boolean; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState<DisputeReason>("DAMAGE");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const first = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    if (!open) return;
    first.current?.focus();
  }, [open]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 5) {
      setErr("Please describe the issue (at least 5 characters).");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      let evidence: string | undefined;
      if (file) evidence = (await api.uploadFile(file, "POD_PHOTO")).url;
      await api.raiseDispute({ consignment_id: item.id, reason, description: text.trim(), evidence_url: evidence });
      setText("");
      setFile(null);
      onDone();
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : "Could not file the dispute. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <PortalModal open={open} busy={busy} onClose={onClose}>
      <motion.form
        role="dialog"
        aria-modal="true"
        aria-labelledby="dispute-title"
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 12, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8 }}
        transition={{ duration: 0.18 }}
        className="w-full max-w-md rounded-[10px] bg-white p-5 text-[#111111] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="dispute-title" className="text-base font-extrabold">Report an issue</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {item.tracking_code} · {item.title}. Unsettled payment is put on hold while we review.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-[5px] p-1 text-slate-500 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <label htmlFor="dispute-reason" className="mt-4 block text-[11px] font-bold uppercase tracking-wide text-slate-600">What went wrong?</label>
        <select
          id="dispute-reason"
          ref={first}
          value={reason}
          onChange={(e) => setReason(e.target.value as DisputeReason)}
          className="mt-1 w-full rounded-[8px] border border-[#E2E8F0] bg-white px-3 py-2.5 text-sm font-semibold"
        >
          {REASONS.map((r) => (
            <option key={r.id} value={r.id}>{r.label}</option>
          ))}
        </select>

        <label htmlFor="dispute-desc" className="mt-3 block text-[11px] font-bold uppercase tracking-wide text-slate-600">Details</label>
        <textarea
          id="dispute-desc"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          maxLength={2000}
          placeholder="Describe what happened"
          className="mt-1 w-full rounded-[8px] border border-[#E2E8F0] bg-white px-3 py-2.5 text-sm focus:border-[#F5C400] focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40"
        />

        <label htmlFor="dispute-photo" className="mt-3 block text-[11px] font-bold uppercase tracking-wide text-slate-600">
          Photo evidence <span className="font-medium normal-case text-slate-500">(optional)</span>
        </label>
        <input
          id="dispute-photo"
          type="file"
          accept="image/*"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="mt-1 block w-full text-xs file:mr-3 file:rounded-[5px] file:border-0 file:bg-[#111111] file:px-3 file:py-2 file:text-xs file:font-bold file:text-[#F5C400]"
        />

        {err && <p role="alert" className="mt-3 rounded-[8px] border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{err}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="min-h-11 rounded-[5px] border border-[#111111]/20 px-4 text-sm font-bold">Cancel</button>
          <button type="submit" disabled={busy} className="min-h-11 rounded-[5px] bg-[#111111] px-4 text-sm font-bold text-[#F5C400] disabled:opacity-60">
            {busy ? "Submitting…" : "Submit report"}
          </button>
        </div>
      </motion.form>
    </PortalModal>
  );
}

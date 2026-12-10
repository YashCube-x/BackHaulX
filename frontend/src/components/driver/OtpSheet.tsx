"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useAnimationControls } from "motion/react";
import { Camera, Loader2, X } from "lucide-react";

/** Throw from `onSubmit` on a 400 GEOFENCE_VIOLATION: the sheet then asks for the Ops override code. */
export class NeedsOverrideError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NeedsOverrideError";
  }
}

interface Props {
  open: boolean;
  title: string;
  subtitle: string;
  hint?: string;
  requirePhoto?: boolean;
  submitLabel: string;
  /** Resolve on success; throw an Error with a user-facing message on failure. */
  onSubmit: (otp: string, photo: File | null, overrideCode?: string) => Promise<void>;
  onClose: () => void;
}

export function OtpSheet({ open, title, subtitle, hint, requirePhoto, submitLabel, onSubmit, onClose }: Props) {
  const [otp, setOtp] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needOverride, setNeedOverride] = useState(false);
  const [override, setOverride] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const shake = useAnimationControls();

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 50);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  if (!open) return null;

  const ready = otp.length === 4 && (!requirePhoto || photo);

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(otp, photo, needOverride && override.trim() ? override.trim() : undefined);
    } catch (e) {
      if (e instanceof NeedsOverrideError) setNeedOverride(true);
      setError(e instanceof Error ? e.message : "Something went wrong.");
      void shake.start({ x: [0, -10, 10, -8, 8, -4, 0], transition: { duration: 0.45 } });
      setBusy(false);
      return;
    }
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-labelledby="otp-title">
      <motion.button
        type="button"
        aria-label="Close"
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.25 }}
        className="absolute inset-0 bg-[#111111]/55"
      />
      <motion.div
        className="safe-bottom relative w-full max-w-md rounded-t-2xl bg-white p-5"
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        transition={{ type: "spring", visualDuration: 0.4, bounce: 0.15 }}
        drag="y"
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, info) => { if (info.offset.y > 120 || info.velocity.y > 600) onClose(); }}
      >
        <span aria-hidden className="mx-auto mb-3 block h-1.5 w-10 rounded-full bg-[#111111]/15" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="otp-title" className="font-display text-xl">{title}</h2>
            <p className="mt-0.5 text-sm text-neutral-600">{subtitle}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-[#111111]/5">
            <X className="h-5 w-5" />
          </button>
        </div>

        <label className="mt-4 block text-xs font-bold uppercase tracking-wide text-neutral-500" htmlFor="otp-input">
          4-digit OTP
        </label>
        <motion.div animate={shake} className="relative mt-2">
          <div className="grid grid-cols-4 gap-3" aria-hidden>
            {[0, 1, 2, 3].map((n) => {
              const filled = n < otp.length;
              const current = n === otp.length;
              return (
                <motion.div
                  key={n}
                  animate={{ scale: filled ? [1, 1.08, 1] : 1 }}
                  transition={{ duration: 0.2 }}
                  className={`num flex h-16 items-center justify-center rounded-xl border-2 text-3xl font-bold ${
                    filled ? "border-[#111111] bg-[#FFF6CC]" : current ? "border-[#F5C400] bg-white ring-2 ring-[#F5C400]/40" : "border-[#111111]/25 bg-white"
                  }`}
                >
                  {filled ? otp[n] : ""}
                </motion.div>
              );
            })}
          </div>
          <input
            id="otp-input"
            ref={inputRef}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 4))}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={4}
            aria-label="4-digit OTP"
            className="absolute inset-0 h-full w-full cursor-text opacity-0"
          />
        </motion.div>
        {hint && <p className="mt-2 text-xs text-neutral-500">{hint}</p>}

        {requirePhoto && (
          <div className="mt-4">
            <p className="text-xs font-bold uppercase tracking-wide text-neutral-500">Proof of delivery photo</p>
            <label className="mt-1 flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-[#111111]/40 px-4 py-3 text-sm font-semibold hover:border-[#111111]">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="Delivery proof preview" className="h-14 w-14 rounded-lg object-cover" />
              ) : (
                <Camera className="h-6 w-6" />
              )}
              <span>{photo ? "Retake photo" : "Photo of delivered goods"}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setPhoto(f);
                  setPreview(f ? URL.createObjectURL(f) : null);
                }}
              />
            </label>
          </div>
        )}

        {needOverride && (
          <div className="mt-4">
            <label htmlFor="override-code" className="block text-xs font-bold uppercase tracking-wide text-neutral-500">
              Ops geofence override code
            </label>
            <input
              id="override-code"
              value={override}
              onChange={(e) => setOverride(e.target.value.toUpperCase().slice(0, 16))}
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="Ask BackHaulX Ops"
              className="num mt-1 h-12 w-full rounded-lg border-2 border-[#111111] bg-white px-3 text-sm font-bold uppercase focus:outline-none focus:ring-2 focus:ring-[#F5C400]"
            />
            <p className="mt-1 text-xs text-neutral-500">
              You are outside the stop&apos;s allowed radius. Call Ops, enter the code they give you, then confirm again.
            </p>
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/8 px-3 py-2 text-sm text-[#991B1B]">
            {error}
          </p>
        )}

        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          disabled={!ready || busy}
          onClick={() => void submit()}
          className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#111111] text-sm font-bold text-[#F5C400] disabled:opacity-40"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {submitLabel}
        </motion.button>
      </motion.div>
    </div>
  );
}

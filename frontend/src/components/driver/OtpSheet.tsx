"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, X } from "lucide-react";

interface Props {
  open: boolean;
  title: string;
  subtitle: string;
  hint?: string;
  requirePhoto?: boolean;
  submitLabel: string;
  /** Resolve on success; throw an Error with a user-facing message on failure. */
  onSubmit: (otp: string, photo: File | null) => Promise<void>;
  onClose: () => void;
}

export function OtpSheet({ open, title, subtitle, hint, requirePhoto, submitLabel, onSubmit, onClose }: Props) {
  const [otp, setOtp] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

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
      await onSubmit(otp, photo);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
      return;
    }
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-labelledby="otp-title">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-[#111111]/55" />
      <div className="safe-bottom relative w-full max-w-md rounded-t-2xl bg-white p-5">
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
        <input
          id="otp-input"
          ref={inputRef}
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 4))}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={4}
          placeholder="••••"
          className="num mt-1 h-16 w-full rounded-xl border-2 border-[#111111] bg-white text-center text-3xl font-bold tracking-[0.6em] focus:outline-none focus:ring-2 focus:ring-[#F5C400] focus:ring-offset-2"
        />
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
              <span>{photo ? "Retake photo" : "Take a photo of the delivered goods"}</span>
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

        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/8 px-3 py-2 text-sm text-[#991B1B]">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={!ready || busy}
          onClick={() => void submit()}
          className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#111111] text-sm font-bold text-[#F5C400] disabled:opacity-40"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {submitLabel}
        </button>
      </div>
    </div>
  );
}

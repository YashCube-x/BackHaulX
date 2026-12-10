"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useId, useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, ChevronDown } from "lucide-react";

type Tab = "track" | "rate";

/** Hero widget: Tracking / Rate & Ship. Tracking goes to the existing /track/[id] page. */
export function TrackWidget() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("track");
  const [id, setId] = useState("");
  const [more, setMore] = useState(false);
  const inputId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = id.trim().toUpperCase();
    if (clean) router.push(`/track/${encodeURIComponent(clean)}`);
  };

  return (
    <div id="track" className="w-full max-w-md scroll-mt-24">
      <div role="tablist" aria-label="Tracking and rates" className="flex gap-1 pl-3">
        {(
          [
            ["track", "Tracking"],
            ["rate", "Rate & Ship"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`relative rounded-t-xl px-5 py-2.5 text-sm font-bold transition-colors ${
              tab === key ? "bg-white text-[#111111]" : "text-neutral-500 hover:text-[#111111]"
            }`}
          >
            {tab === key && (
              <motion.span layoutId="hero-tab" className="absolute inset-x-4 -bottom-px h-[3px] rounded bg-[#F5C400]" />
            )}
            {label}
          </button>
        ))}
      </div>

      <div className="rounded-2xl rounded-tl-none border border-[#111111]/12 bg-white p-4 shadow-[0_18px_40px_-24px_rgba(17,17,17,0.35)]">
        {tab === "track" ? (
          <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row">
            <label htmlFor={inputId} className="sr-only">
              Tracking ID
            </label>
            <input
              id={inputId}
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="Tracking ID (e.g. BHX-7K9M4P2X)"
              autoComplete="off"
              className="h-12 w-full rounded-xl sm:flex-1 border border-[#111111]/20 bg-[#FAFAF7] px-4 text-sm font-medium outline-none transition focus:border-[#111111] focus:ring-2 focus:ring-[#F5C400]"
            />
            <button
              type="submit"
              disabled={!id.trim()}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#111111] px-6 text-sm font-bold text-[#F5C400] transition active:scale-95 hover:bg-black disabled:opacity-50"
            >
              Track <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-neutral-700">Pickup, drop and weight. Your rate in seconds.</p>
            <Link
              href="/#quote"
              className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#F5C400] px-6 text-sm font-bold text-[#111111] transition active:scale-95 hover:bg-[#E6B800]"
            >
              Get a rate <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => setMore((m) => !m)}
        aria-expanded={more}
        className="ml-6 inline-flex items-center gap-1 rounded-b-xl border border-t-0 border-[#111111]/12 bg-[#FFF6CC] px-4 py-1.5 text-xs font-bold text-[#111111]"
      >
        More details <ChevronDown className={`h-3.5 w-3.5 transition-transform ${more ? "rotate-180" : ""}`} />
      </button>
      {more && (
        <p className="mt-2 max-w-sm text-xs text-neutral-600">
          Your tracking ID is on your booking confirmation. Sign in to see all your shipments in one place.
        </p>
      )}
    </div>
  );
}

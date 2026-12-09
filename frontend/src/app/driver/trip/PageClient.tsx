"use client";

import { AnimatePresence, MotionButton, Pop, Rise, press } from "@/components/driver/ui";
import { CountUp } from "@/components/motion/primitives";
import { motion } from "motion/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { CheckCircle2, Copy, Crosshair, MapPin, Navigation, PackageCheck, Radio, Truck } from "lucide-react";
import { useDriver } from "@/components/driver/DriverContext";
import { OtpSheet } from "@/components/driver/OtpSheet";
import { ApiError, ConsignmentSummary, api, isMockMode } from "@/lib/api";
import { DEMO_DELIVERY_OTP, DEMO_PICKUP_OTP, DEMO_STOPS } from "@/lib/driverMock";
import { formatDistance, haversineM } from "@/lib/geo";
import { formatInr } from "@/lib/loadPlanner";

const GEOFENCE_M = 200;

type Sheet = { kind: "PICKUP" | "DELIVERY"; id: number } | null;

export default function ActiveTripPage() {
  const d = useDriver();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const demo = isMockMode();

  const loads = useMemo(() => d.matched.filter((c) => d.acceptedIds.includes(c.id)), [d.matched, d.acceptedIds]);
  const delivered = loads.filter((c) => d.progress[c.id] === "DELIVERED").length;
  const allDone = loads.length > 0 && delivered === loads.length;
  const settlementTotal = Math.round(loads.reduce((s, c) => s + c.offered_rate, 0) * 0.4);

  if (d.hydrating && d.phase !== "ACCEPTED") {
    return <p className="text-sm text-neutral-500" role="status">Loading your trip…</p>;
  }

  if (d.phase !== "ACCEPTED" || loads.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-2xl">Active trip</h1>
        <p className="rounded-xl border border-dashed border-[#111111]/30 bg-white p-4 text-sm text-neutral-700">
          No active trip. Accept a detour offer on{" "}
          <Link href="/driver" className="font-bold underline underline-offset-4">Home</Link> to start.
        </p>
      </div>
    );
  }

  // Real pickup/drop come from the consignment (3B); demo data falls back to DEMO_STOPS.
  const stop = (c: ConsignmentSummary) => {
    if (c.pickup_lat != null && c.pickup_lon != null && c.dropoff_lat != null && c.dropoff_lon != null) {
      return {
        pickup: { name: c.pickup_name ?? "Pickup", lat: c.pickup_lat, lon: c.pickup_lon },
        drop: { name: c.dropoff_name ?? "Drop", lat: c.dropoff_lat, lon: c.dropoff_lon },
      };
    }
    return DEMO_STOPS[c.id];
  };
  const distanceTo = (p?: { lat: number; lon: number }) =>
    d.fix && p ? haversineM({ lat: d.fix.lat, lon: d.fix.lon }, p) : null;

  const copyLink = async (id: number) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/track/${id}`);
      setCopied(id);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      /* clipboard blocked: the link is also shown as text */
    }
  };

  const submitPickup = async (id: number, otp: string) => {
    try {
      await d.verifyPickup(id, otp);
      setSheet(null);
    } catch (e) {
      throw new Error(e instanceof ApiError || e instanceof Error ? e.message : "Verification failed.");
    }
  };

  const submitDelivery = async (id: number, otp: string, photo: File | null) => {
    if (!photo) throw new Error("Add a delivery photo.");
    try {
      // Upload the photo (A2), then send its url as `pod_photo_url`.
      const { url } = await api.uploadFile(photo, "POD_PHOTO");
      await d.verifyDelivery(id, otp, url);
      setSheet(null);
    } catch (e) {
      throw new Error(e instanceof ApiError || e instanceof Error ? e.message : "Verification failed.");
    }
  };

  const active = sheet ? loads.find((c) => c.id === sheet.id) : null;

  return (
    <div className="space-y-5 pb-4">
      <div>
        <h1 className="font-display text-2xl">Active trip</h1>
        <p className="num text-sm text-neutral-600">
          {d.lastForm?.origin} → {d.lastForm?.destination} · {delivered}/{loads.length} delivered
        </p>
      </div>

      {/* Location sharing */}
      <section className="rounded-xl border border-[#111111]/12 bg-white p-4" aria-label="Location sharing">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Radio className={`h-5 w-5 ${d.streaming ? "text-[#16A34A]" : "text-neutral-400"}`} />
            <div>
              <p className="text-sm font-bold">{d.streaming ? "Sharing location" : "Location sharing off"}</p>
              <p className="text-xs text-neutral-500">
                {d.streaming
                  ? d.lastSentAt
                    ? `Sent ${d.sentCount}× · every 5 s`
                    : "Waiting for first fix…"
                  : "Receivers can follow your truck"}
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={d.streaming}
            aria-label="Share live location"
            onClick={() => d.setStreaming(!d.streaming)}
            className={`flex h-8 w-14 shrink-0 items-center rounded-full p-1 ${d.streaming ? "bg-[#111111]" : "bg-[#111111]/25"}`}
          >
            <span className={`h-6 w-6 rounded-full bg-[#F5C400] transition-transform ${d.streaming ? "translate-x-6" : ""}`} />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Location source">
          {(["SIMULATED", "LIVE"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={d.gpsMode === m}
              onClick={() => d.setGpsMode(m)}
              className={`min-h-11 rounded-lg border px-2 text-xs font-bold ${
                d.gpsMode === m ? "border-[#111111] bg-[#111111] text-[#F5C400]" : "border-[#111111]/20"
              }`}
            >
              {m === "SIMULATED" ? "Simulated drive" : "Phone GPS"}
            </button>
          ))}
        </div>
        {d.fix && (
          <p className="num mt-2 text-xs text-neutral-600">
            {d.fix.lat.toFixed(4)}, {d.fix.lon.toFixed(4)} · {Math.round(d.fix.speedKmh)} km/h
          </p>
        )}
        {d.gpsError && <p role="alert" className="mt-2 text-xs font-semibold text-[#991B1B]">{d.gpsError}</p>}
        <p className="mt-2 text-[11px] leading-snug text-neutral-500">
          Location shares only while this screen is open.
        </p>
      </section>

      {d.mapsUrl && (
        <a href={d.mapsUrl} target="_blank" rel="noreferrer" className="flex h-12 items-center justify-center gap-2 rounded-lg bg-[#111111] text-sm font-bold text-[#F5C400]">
          <Navigation className="h-4 w-4" /> Open in Google Maps
        </a>
      )}

      {/* Loads */}
      <section className="space-y-3" aria-label="Loads on this trip">
        {loads.map((c) => {
          const st = d.progress[c.id];
          const s = stop(c);
          const picked = st === "PICKED_UP" || st === "IN_TRANSIT" || st === "DELIVERED";
          const done = st === "DELIVERED";
          const target = picked ? s?.drop : s?.pickup;
          const dist = !done ? distanceTo(target) : null;
          const inside = dist != null && dist <= GEOFENCE_M;
          return (
            <Rise key={c.id}><article className="rounded-xl border border-[#111111]/12 bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold">{c.title}</h3>
                  <p className="num text-xs text-neutral-600">{formatInr(c.weight_kg)} kg · ₹{formatInr(c.offered_rate)}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${done ? "bg-[#16A34A]/15 text-[#15803D]" : picked ? "bg-[#111111] text-[#F5C400]" : "bg-[#F5C400]"}`}>
                  {done ? "Delivered" : picked ? "In transit" : "To pick up"}
                </span>
              </div>

              <ol className="mt-3 flex items-center gap-2 text-[11px] font-semibold text-neutral-500" aria-label="Progress">
                {["Pickup", "In transit", "Delivered"].map((label, i) => {
                  const reached = i === 0 ? picked : i === 1 ? picked : done;
                  return (
                    <li key={label} className="flex flex-1 flex-col gap-1">
                      <span className="h-1.5 overflow-hidden rounded-full bg-[#111111]/12"><motion.span className="block h-full origin-left rounded-full bg-[#111111]" initial={false} animate={{ scaleX: reached ? 1 : 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} /></span>
                      <span className={reached ? "text-[#111111]" : ""}>{label}</span>
                    </li>
                  );
                })}
              </ol>

              {!done && target && (
                <div className="mt-3 flex items-start gap-2 text-xs">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{picked ? "Drop" : "Pickup"}: {target.name}</p>
                    <p className="num text-neutral-600">
                      {dist != null ? (
                        <>
                          {formatDistance(dist)} away ·{" "}
                          <span className={inside ? "font-bold text-[#15803D]" : "font-bold text-[#991B1B]"}>
                            {inside ? "inside gate zone" : `outside ${GEOFENCE_M} m zone`}
                          </span>
                        </>
                      ) : (
                        "Start location sharing to see distance"
                      )}
                    </p>
                  </div>
                  {d.gpsMode === "SIMULATED" && d.streaming && (
                    <button type="button" onClick={() => d.pinTo(target)} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-[#111111]/30 px-2 text-[11px] font-bold">
                      <Crosshair className="h-3.5 w-3.5" /> Park here
                    </button>
                  )}
                </div>
              )}

              <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
                {!done ? (
                  <MotionButton
                    type="button"
                    {...press}
                    disabled={!d.fix}
                    onClick={() => setSheet({ kind: picked ? "DELIVERY" : "PICKUP", id: c.id })}
                    className="flex h-12 items-center justify-center gap-2 rounded-lg bg-[#111111] text-sm font-bold text-[#F5C400] disabled:opacity-40"
                  >
                    {picked ? <PackageCheck className="h-4 w-4" /> : <Truck className="h-4 w-4" />}
                    {picked ? "Deliver" : "Verify pickup"}
                  </MotionButton>
                ) : (
                  <p className="flex h-12 items-center gap-2 text-sm font-bold text-[#15803D]">
                    <CheckCircle2 className="h-5 w-5" /> Delivered · {d.settlement[c.id]?.toLowerCase() ?? "pending"}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void copyLink(c.id)}
                  aria-label={`Copy tracking link for ${c.title}`}
                  className="flex h-12 items-center gap-1.5 rounded-lg border border-[#111111]/30 px-3 text-xs font-bold"
                >
                  <Copy className="h-4 w-4" /> {copied === c.id ? "Copied" : "Track link"}
                </button>
              </div>
              {!d.fix && !done && <p className="mt-2 text-[11px] text-neutral-500">Turn on location to verify.</p>}
            </article></Rise>
          );
        })}
      </section>

      <AnimatePresence>
      {allDone && (
        <Pop key="done" className="rounded-xl border border-[#16A34A]/40 bg-[#16A34A]/8 p-4">
          <h2 className="font-display text-lg text-[#15803D]">Trip complete</h2>
          <p className="num mt-1 text-sm">
            Settlement <strong><CountUp to={settlementTotal} prefix="₹" /></strong> after proof checks.
          </p>
          <Link href="/driver/earnings" className="mt-3 flex h-12 items-center justify-center rounded-lg bg-[#111111] text-sm font-bold text-[#F5C400]">
            See earnings
          </Link>
        </Pop>
      )}
      </AnimatePresence>

      {sheet?.kind === "PICKUP" && (
      <OtpSheet
        key={`P${sheet.id}`}
        open
        title="Verify pickup"
        subtitle={active ? `Ask the sender for the OTP · ${active.title}` : ""}
        hint={demo ? `Demo OTP: ${DEMO_PICKUP_OTP}` : undefined}
        submitLabel="Confirm pickup"
        onSubmit={async (otp) => {
          if (active) await submitPickup(active.id, otp);
        }}
        onClose={() => setSheet(null)}
      />
      )}
      {sheet?.kind === "DELIVERY" && (
      <OtpSheet
        key={`D${sheet.id}`}
        open
        title="Confirm delivery"
        subtitle={active ? `Ask the receiver for the OTP · ${active.title}` : ""}
        hint={demo ? `Demo OTP: ${DEMO_DELIVERY_OTP}` : undefined}
        requirePhoto
        submitLabel="Confirm delivery"
        onSubmit={async (otp, photo) => {
          if (active) await submitDelivery(active.id, otp, photo);
        }}
        onClose={() => setSheet(null)}
      />
      )}
    </div>
  );
}

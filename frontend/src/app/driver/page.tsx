"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, ChevronRight, Loader2, MapPin, Navigation, TriangleAlert } from "lucide-react";
import { useDriver } from "@/components/driver/DriverContext";
import { CITY_HUBS } from "@/lib/corridors";
import { formatInr, formatKg, planLoads, totalCapacityKg } from "@/lib/loadPlanner";

const DEADLINES = [
  { label: "2 hours", minutes: 120 },
  { label: "4 hours", minutes: 240 },
  { label: "6 hours", minutes: 360 },
  { label: "Tonight", minutes: 600 },
];

const field =
  "h-12 w-full rounded-lg border border-[#111111] bg-white px-3 text-sm font-medium text-[#111111] focus:outline-none focus:ring-2 focus:ring-[#111111] focus:ring-offset-2 focus:ring-offset-[#F5C400]";

export default function DriverHome() {
  const d = useDriver();
  const [origin, setOrigin] = useState("Agra");
  const [destination, setDestination] = useState("Kanpur");
  const [capacity, setCapacity] = useState(3800);
  const [deadline, setDeadline] = useState(360);

  const plan = planLoads(d.truck, d.booked, []);
  const cap = totalCapacityKg(d.truck);
  const usedPct = ((cap - plan.totals.freeKg) / cap) * 100;
  const busy = d.phase === "MATCHING";
  const sameCity = origin === destination;

  return (
    <div className="space-y-5">
      <section>
        <h1 className="font-display text-2xl font-extrabold">Namaste, Rajesh</h1>
        <div className="mt-2 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#16A34A]/40 bg-[#16A34A]/10 px-2.5 py-1 text-xs font-semibold text-[#15803D]">
            <Check className="h-3.5 w-3.5" strokeWidth={3} /> KYC verified
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={d.online}
            onClick={() => d.setOnline(!d.online)}
            className="flex min-h-12 items-center gap-3 rounded-full pl-3 text-sm font-semibold"
          >
            {d.online ? "Online" : "Offline"}
            <span
              className={`flex h-8 w-14 items-center rounded-full p-1 transition-colors ${
                d.online ? "bg-[#111111]" : "bg-[#111111]/25"
              }`}
            >
              <span
                className={`h-6 w-6 rounded-full bg-[#F5C400] transition-transform ${
                  d.online ? "translate-x-6" : "translate-x-0"
                }`}
              />
            </span>
          </button>
        </div>
      </section>

      {d.error && (
        <div role="alert" className="flex gap-2 rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/8 p-3 text-sm text-[#991B1B]">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          {d.error}
        </div>
      )}

      {/* Broadcast */}
      <section className="rounded-2xl bg-[#F5C400] p-4">
        <h2 className="font-display text-xl font-extrabold">Broadcast empty return trip</h2>
        <p className="mt-0.5 text-sm text-[#111111]/75">Tell us where you are going. We find loads inside a 15 km corridor.</p>
        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!sameCity) void d.broadcast({ origin, destination, capacityKg: capacity, deadlineMinutes: deadline });
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-bold">
              From
              <select className={`${field} mt-1`} value={origin} onChange={(e) => setOrigin(e.target.value)}>
                {CITY_HUBS.map((h) => <option key={h.name}>{h.name}</option>)}
              </select>
            </label>
            <label className="block text-xs font-bold">
              To
              <select className={`${field} mt-1`} value={destination} onChange={(e) => setDestination(e.target.value)}>
                {CITY_HUBS.map((h) => <option key={h.name}>{h.name}</option>)}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-bold">
              Free capacity (kg)
              <input
                className={`${field} num mt-1`}
                type="number"
                inputMode="numeric"
                min={100}
                max={cap}
                step={50}
                value={capacity}
                onChange={(e) => setCapacity(Math.max(0, Number(e.target.value)))}
              />
            </label>
            <label className="block text-xs font-bold">
              Reach within
              <select className={`${field} mt-1`} value={deadline} onChange={(e) => setDeadline(Number(e.target.value))}>
                {DEADLINES.map((o) => <option key={o.minutes} value={o.minutes}>{o.label}</option>)}
              </select>
            </label>
          </div>
          {sameCity && <p className="text-xs font-semibold text-[#991B1B]">Pick two different cities.</p>}
          <button
            type="submit"
            disabled={busy || sameCity || capacity < 100}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#111111] text-sm font-bold text-[#F5C400] disabled:opacity-50"
          >
            {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Finding loads…</> : <>Broadcast trip <ArrowRight className="h-4 w-4" /></>}
          </button>
        </form>
      </section>

      {/* Truck load strip */}
      <Link
        href="/driver/trips"
        className="flex min-h-16 items-center gap-3 rounded-xl border border-[#111111]/12 bg-white p-4"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Truck load</span>
            <span className="num text-sm font-semibold">{formatInr(cap - plan.totals.freeKg)} of {formatInr(cap)} kg</span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-[#111111]/8">
            <div className="h-full bg-[#F5C400]" style={{ width: `${usedPct}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-neutral-600">
            <span className="num font-semibold text-[#16A34A]">{formatKg(plan.totals.freeKg)}</span> free · see 3D bays
          </p>
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-neutral-400" />
      </Link>

      {/* Offers */}
      {d.phase === "OFFERED" && d.economics && (
        <section className="space-y-3" aria-label="Detour offer">
          <h2 className="font-display text-lg font-bold">Detour offer</h2>
          <div className="rounded-xl border border-[#111111] bg-white p-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <MapPin className="h-4 w-4" />
              {d.lastForm?.origin} → {d.lastForm?.destination}
              <span className="num ml-auto text-xs font-medium text-neutral-500">{d.matched.length} loads</span>
            </div>
            <ul className="mt-3 divide-y divide-[#111111]/8 text-sm">
              {d.matched.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate">{c.title}</span>
                  <span className="num shrink-0 text-xs text-neutral-600">{formatInr(c.weight_kg)} kg</span>
                </li>
              ))}
            </ul>
            <dl className="num mt-3 space-y-1.5 border-t border-[#111111]/10 pt-3 text-sm">
              <Row label="Gross billing" value={`₹${formatInr(d.economics.gross_billing)}`} />
              <Row label="Detour cost" value={`− ₹${formatInr(d.economics.detour_cost)}`} />
              <Row label="Net profit" value={`₹${formatInr(d.economics.net_profit)}`} strong />
              <Row label="60% advance on accept" value={`₹${formatInr(d.economics.advance_60_pct)}`} />
            </dl>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button type="button" onClick={() => void d.decline()} className="h-12 rounded-lg border border-[#111111] text-sm font-bold">
                Decline
              </button>
              <button type="button" onClick={() => void d.confirm()} className="h-12 rounded-lg bg-[#111111] text-sm font-bold text-[#F5C400]">
                Accept
              </button>
            </div>
            <Link href="/driver/trips" className="mt-3 flex min-h-11 items-center justify-center gap-1 text-xs font-semibold underline underline-offset-4">
              Choose which loads fit in the 3D truck
            </Link>
          </div>
        </section>
      )}

      {d.phase === "ACCEPTED" && (
        <section className="rounded-xl border border-[#16A34A]/40 bg-[#16A34A]/8 p-4">
          <h2 className="font-display text-lg font-bold text-[#15803D]">Trip accepted</h2>
          <p className="num mt-1 text-sm">
            Advance <strong>₹{formatInr(d.advanceAmount ?? 0)}</strong> is on its way to your account.
          </p>
          <Link
            href="/driver/trip"
            className="mt-3 flex h-12 items-center justify-center gap-2 rounded-lg bg-[#F5C400] text-sm font-bold text-[#111111]"
          >
            Start trip: pickup OTP and tracking <ArrowRight className="h-4 w-4" />
          </Link>
          {d.mapsUrl && (
            <a
              href={d.mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-3 flex h-12 items-center justify-center gap-2 rounded-lg bg-[#111111] text-sm font-bold text-[#F5C400]"
            >
              <Navigation className="h-4 w-4" /> Open in Google Maps
            </a>
          )}
        </section>
      )}

      {d.phase === "DECLINED" && (
        <p className="rounded-lg border border-[#111111]/12 bg-white p-3 text-sm text-neutral-600">
          Offer declined. Pull down or broadcast again to look for new loads.
        </p>
      )}
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between">
      <dt className="font-sans text-neutral-600">{label}</dt>
      <dd className={strong ? "text-base font-bold text-[#16A34A]" : "font-semibold"}>{value}</dd>
    </div>
  );
}

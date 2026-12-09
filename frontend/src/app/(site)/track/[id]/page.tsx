"use client";

import Link from "next/link";
import { Suspense, use } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { ArrowLeft, Check, Clock, Gauge, Truck } from "lucide-react";
import { Reveal } from "@/components/motion/primitives";
import { useLiveTrack, type LinkState } from "@/components/track/useLiveTrack";
import { TrackMapView } from "@/components/track/TrackMapView";
import type { ConsignmentStatus } from "@/lib/api";

const STEPS: { key: string; label: string; reached: ConsignmentStatus[] }[] = [
  { key: "assigned", label: "Driver assigned", reached: ["ASSIGNED", "PICKED_UP", "IN_TRANSIT", "DELIVERED", "SETTLED"] },
  { key: "pickup", label: "Picked up", reached: ["PICKED_UP", "IN_TRANSIT", "DELIVERED", "SETTLED"] },
  { key: "transit", label: "In transit", reached: ["IN_TRANSIT", "DELIVERED", "SETTLED"] },
  { key: "delivered", label: "Delivered", reached: ["DELIVERED", "SETTLED"] },
];

const LINK: Record<LinkState, { text: string; cls: string }> = {
  connecting: { text: "Connecting", cls: "bg-neutral-200 text-neutral-700" },
  live: { text: "Live", cls: "bg-[#16A34A] text-white" },
  polling: { text: "Updating every 10s", cls: "bg-[#F5C400] text-[#111111]" },
  demo: { text: "Demo drive", cls: "bg-[#111111] text-[#F5C400]" },
  ended: { text: "Trip ended", cls: "bg-neutral-200 text-neutral-700" },
  error: { text: "Offline", cls: "bg-[#DC2626] text-white" },
};

function mask(reg: string | null) {
  return reg ? `${reg.slice(0, 5)}••${reg.slice(-2)}` : "—";
}

export default function TrackPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-5xl px-4 py-6 text-sm">Loading shipment…</main>}>
      <TrackView params={params} />
    </Suspense>
  );
}

function TrackView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const cid = Number(id);
  const sp = useSearchParams();
  const tripParam = sp.get("trip");
  const tripId = tripParam && Number(tripParam) > 0 ? Number(tripParam) : null;
  const t = useLiveTrack(Number.isFinite(cid) ? cid : 0, tripId);
  const link = LINK[t.link];
  const firstName = t.snapshot?.driver_name?.split(" ")[0] ?? null;

  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <Link href="/shipper" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold">
        <ArrowLeft className="h-4 w-4" /> My shipments
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl sm:text-4xl">Shipment #{id}</h1>
        <span role="status" className={`rounded-full px-3 py-1 text-xs font-bold ${link.cls}`}>{link.text}</span>
      </div>

      {t.error && <p role="alert" className="mt-4 rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/8 px-3 py-2 text-sm text-[#991B1B]">{t.error}</p>}

      <div className="mt-4 grid gap-4 md:grid-cols-[1fr_320px]">
        <Reveal y={20}>
        <div className="h-[55vh] min-h-72 overflow-hidden rounded-xl border border-[#111111]/15 md:h-[28rem]">
          <TrackMapView pos={t.pos} heading={t.heading} route={t.route} trail={t.trail} />
        </div>
        </Reveal>

        <Reveal delay={0.12} y={20}><aside className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#111111]/15 bg-white p-3">
              <p className="flex items-center gap-1 text-[11px] font-bold uppercase text-neutral-500"><Clock className="h-3 w-3" /> ETA</p>
              <p className="num mt-1 text-xl">{t.etaMinutes != null ? `${Math.floor(t.etaMinutes / 60)}h ${t.etaMinutes % 60}m` : "—"}</p>
            </div>
            <div className="rounded-xl border border-[#111111]/15 bg-white p-3">
              <p className="flex items-center gap-1 text-[11px] font-bold uppercase text-neutral-500"><Gauge className="h-3 w-3" /> Speed</p>
              <p className="num mt-1 text-xl">{t.speedKmh != null ? `${Math.round(t.speedKmh)} km/h` : "—"}</p>
            </div>
          </div>

          <div className="rounded-xl border border-[#111111]/15 bg-white p-4">
            <p className="flex items-center gap-2 text-sm font-bold"><Truck className="h-4 w-4" /> {firstName ?? "Driver not assigned yet"}</p>
            <p className="num mt-1 text-sm text-neutral-600">Vehicle {mask(t.snapshot?.vehicle_reg ?? null)}</p>
          </div>

          <ol className="rounded-xl border border-[#111111]/15 bg-white p-4" aria-label="Shipment progress">
            {STEPS.map((st, i) => {
              const on = t.status ? st.reached.includes(t.status) : false;
              return (
                <li key={st.key} className="flex items-center gap-3 py-2">
                  <motion.span
                    initial={false}
                    animate={{ scale: on ? [1, 1.25, 1] : 1, backgroundColor: on ? "#16A34A" : "#FFFFFF", borderColor: on ? "#16A34A" : "#D4D4D4" }}
                    transition={{ duration: 0.35 }}
                    className="flex h-6 w-6 items-center justify-center rounded-full border-2 text-white"
                  >
                    {on && <Check className="h-3.5 w-3.5" />}
                  </motion.span>
                  <span className={`text-sm ${on ? "font-bold" : "text-neutral-500"}`}>{st.label}</span>
                  {i < STEPS.length - 1 && null}
                </li>
              );
            })}
          </ol>
          {t.updatedAt && <p className="num text-xs text-neutral-500">Updated {t.updatedAt.toLocaleTimeString("en-IN")}</p>}
        </aside></Reveal>
      </div>
    </main>
  );
}

"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Navigation, TriangleAlert } from "lucide-react";
import { useDriver } from "@/components/driver/DriverContext";
import { TruckLoadPlanner, type PlannerItem } from "@/components/truck/TruckLoadPlanner";
import { formatInr, planLoads } from "@/lib/loadPlanner";
import { MotionButton, press } from "@/components/driver/ui";
import { RouteNotices } from "@/components/driver/RouteNotices";

export default function TripsPage() {
  const d = useDriver();

  const items = useMemo<PlannerItem[]>(
    () => d.matched.map((c) => ({ id: c.id, title: c.title, weightKg: c.weight_kg, rate: c.offered_rate })),
    [d.matched]
  );
  const acceptedItems = useMemo<PlannerItem[]>(
    () => items.filter((i) => d.acceptedIds.includes(i.id)),
    [items, d.acceptedIds]
  );
  const chosen = items.filter((i) => d.selectedIds.includes(i.id));
  const plan = useMemo(() => planLoads(d.truck, d.booked, chosen), [d.truck, d.booked, chosen]);
  const chosenKg = chosen.reduce((s, i) => s + i.weightKg, 0);
  const chosenRate = chosen.reduce((s, i) => s + (i.rate ?? 0), 0);
  const hasOffer = d.phase === "OFFERED" && items.length > 0;
  const canConfirm = hasOffer && chosen.length > 0 && plan.unplaced.length === 0;

  return (
    <div className="space-y-4 pb-20">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Truck load planner</h1>
      </div>

      {d.error && (
        <div role="alert" className="flex gap-2 rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/8 p-3 text-sm text-[#991B1B]">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          {d.error}
        </div>
      )}

      {hasOffer && <RouteNotices notices={d.routeNotices} />}

      <TruckLoadPlanner
        truck={d.truck}
        booked={d.booked}
        items={hasOffer ? items : d.phase === "ACCEPTED" ? acceptedItems : []}
        selectedIds={hasOffer ? d.selectedIds : d.acceptedIds}
        onToggle={d.toggleSelected}
        readOnly={!hasOffer}
      />

      {!hasOffer && d.phase !== "ACCEPTED" && !d.hydrating && (
        <p className="rounded-xl border border-dashed border-[#111111]/30 bg-white p-4 text-sm text-neutral-700">
          No loads yet.{" "}
          <Link href="/driver" className="font-bold underline underline-offset-4">
            Find loads
          </Link>{" "}
          first.
        </p>
      )}

      {d.phase === "ACCEPTED" && (
        <Link
          href="/driver/trip"
          className="flex h-12 items-center justify-center rounded-lg bg-[#F5C400] text-sm font-bold text-[#111111]"
        >
          Go to active trip
        </Link>
      )}

      {d.phase === "ACCEPTED" && d.mapsUrl && (
        <a
          href={d.mapsUrl}
          target="_blank"
          rel="noreferrer"
          className="flex h-12 items-center justify-center gap-2 rounded-lg bg-[#111111] text-sm font-bold text-[#F5C400]"
        >
          <Navigation className="h-4 w-4" /> Open in Google Maps
        </a>
      )}

      {hasOffer && (
        <div className="safe-bottom fixed bottom-16 left-1/2 z-30 w-full max-w-md -translate-x-1/2 border-t border-[#111111]/12 bg-[#FAFAF7]/95 px-4 pb-3 pt-3 backdrop-blur-0">
          <MotionButton
            type="button"
            {...press}
            disabled={!canConfirm}
            onClick={() => void d.confirm()}
            className="num flex h-12 w-full items-center justify-center rounded-lg bg-[#111111] text-sm font-bold text-[#F5C400] disabled:opacity-40"
          >
            {chosen.length === 0
              ? "Select a load"
              : `Confirm ${chosen.length} load${chosen.length > 1 ? "s" : ""}, ${formatInr(chosenKg)} kg · ₹${formatInr(chosenRate)}`}
          </MotionButton>
        </div>
      )}
    </div>
  );
}

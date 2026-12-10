"use client";

import { memo, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDown, Clock, IndianRupee, MapPin, Navigation, Package, Truck, User } from "lucide-react";
import type { AdminConsignmentItem, AdminTripFeature } from "./AdminMap";

export interface TripDriver {
  driver_id: number;
  name: string;
  phone: string;
  vehicle_reg: string | null;
  vehicle_model: string | null;
  capacity_kg: number | null;
}

const ACTIVE = new Set(["MATCHED", "ASSIGNED", "IN_PROGRESS"]);
type Filter = "ALL" | "ACTIVE" | "DONE" | "DECLINED";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "ACTIVE", label: "Active" },
  { id: "DONE", label: "Completed" },
  { id: "DECLINED", label: "Declined" },
];

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

function tone(status: string) {
  if (status === "IN_PROGRESS") return "bg-emerald-100 text-emerald-800";
  if (status === "ASSIGNED") return "bg-[#FFF6CC] text-[#111111]";
  if (status === "MATCHED") return "bg-sky-100 text-sky-800";
  if (status === "DECLINED") return "bg-red-100 text-red-700";
  return "bg-neutral-100 text-neutral-700";
}

function Stat({ icon: Icon, label, value }: { icon: typeof Clock; label: string; value: string }) {
  return (
    <div className="rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2">
      <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
        <Icon className="h-3 w-3" /> {label}
      </p>
      <p className="mt-0.5 text-sm font-bold tabular-nums">{value}</p>
    </div>
  );
}

function TripCard({
  trip, loads, driver, open, onToggle,
}: {
  trip: AdminTripFeature; loads: AdminConsignmentItem[]; driver?: TripDriver; open: boolean; onToggle: () => void;
}) {
  const kg = loads.reduce((a, c) => a + c.weight_kg, 0);
  const hasFix = trip.last_lat != null && trip.last_lon != null;
  return (
    <li className="rounded-[5px] border border-[#E2E8F0] bg-white">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 p-4 text-left"
      >
        <span className="font-mono text-sm font-extrabold">#{trip.trip_id}</span>
        <span className="min-w-0 flex-1 text-sm font-bold">
          {trip.origin_name} <span className="text-neutral-400">→</span> {trip.dest_name}
        </span>
        <span className={`rounded-[5px] px-2 py-0.5 text-xs font-bold ${tone(trip.status)}`}>{trip.status.replace("_", " ")}</span>
        <span className="hidden text-xs text-neutral-500 sm:inline">
          {driver?.name ?? `Driver #${trip.driver_id}`} · {loads.length} load{loads.length === 1 ? "" : "s"}
        </span>
        <span className="text-sm font-bold tabular-nums text-emerald-700">{inr(trip.net_profit_inr)}</span>
        <ChevronDown className={`h-4 w-4 text-neutral-500 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="border-t border-[#E2E8F0] p-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Stat icon={User} label="Driver" value={driver?.name ?? `#${trip.driver_id}`} />
            <Stat icon={Truck} label="Vehicle" value={driver?.vehicle_reg ?? "—"} />
            <Stat icon={Clock} label="ETA" value={trip.eta_minutes != null ? `${trip.eta_minutes} min` : "—"} />
            <Stat icon={Package} label="Load" value={`${kg.toLocaleString("en-IN")} kg${driver?.capacity_kg ? ` / ${driver.capacity_kg.toLocaleString("en-IN")}` : ""}`} />
            <Stat icon={IndianRupee} label="Gross billing" value={inr(trip.gross_billing_inr)} />
            <Stat icon={IndianRupee} label="Detour cost" value={inr(trip.detour_cost_inr)} />
          </div>
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-600">
            <span className="inline-flex items-center gap-1"><Navigation className="h-3.5 w-3.5" /> Buffer {(trip.buffer_meters / 1000).toFixed(0)} km</span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" />
              {hasFix ? `Last fix ${trip.last_lat!.toFixed(4)}, ${trip.last_lon!.toFixed(4)}` : "No GPS fix yet"}
            </span>
            {driver?.phone && <span>{driver.phone}</span>}
          </p>

          <h3 className="mt-4 text-xs font-bold uppercase tracking-wide text-neutral-500">Loads on this trip</h3>
          {loads.length === 0 ? (
            <p className="mt-2 text-sm text-neutral-500">No consignments assigned.</p>
          ) : (
            <ul className="mt-2 divide-y divide-[#E2E8F0] rounded-[5px] border border-[#E2E8F0]">
              {loads.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm">
                  <span className="font-mono text-xs font-bold text-neutral-500">#{c.id}</span>
                  <span className="min-w-0 flex-1 font-semibold">{c.title}</span>
                  <span className="text-xs text-neutral-600">{c.pickup_name} → {c.dropoff_name}</span>
                  <span className="text-xs tabular-nums">{c.weight_kg} kg</span>
                  <span className="text-xs font-bold tabular-nums">{inr(c.offered_rate)}</span>
                  <span className={`rounded-[5px] px-2 py-0.5 text-[11px] font-bold ${tone(c.status)}`}>{c.status.replace("_", " ")}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

export const TripsPanel = memo(function TripsPanel({
  trips, consignments, drivers,
}: { trips: AdminTripFeature[]; consignments: AdminConsignmentItem[]; drivers: TripDriver[] }) {
  const reduce = useReducedMotion();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [openId, setOpenId] = useState<number | null>(null);

  const byDriver = useMemo(() => new Map(drivers.map((d) => [d.driver_id, d])), [drivers]);
  const sorted = useMemo(
    () => [...trips].sort((a, b) => Number(ACTIVE.has(b.status)) - Number(ACTIVE.has(a.status)) || b.trip_id - a.trip_id),
    [trips]
  );
  const shown = sorted.filter((t) =>
    filter === "ALL" ? true : filter === "ACTIVE" ? ACTIVE.has(t.status) : filter === "DECLINED" ? t.status === "DECLINED" : !ACTIVE.has(t.status) && t.status !== "DECLINED"
  );
  const count = (f: Filter) =>
    f === "ALL" ? trips.length : trips.filter((t) => (f === "ACTIVE" ? ACTIVE.has(t.status) : f === "DECLINED" ? t.status === "DECLINED" : !ACTIVE.has(t.status) && t.status !== "DECLINED")).length;
  const inTransit = trips.filter((t) => t.status === "IN_PROGRESS").length;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Trips</h2>
        <div className="flex flex-wrap gap-2 text-xs font-bold">
          <span className="rounded-[5px] bg-[#FFF6CC] px-2.5 py-1">{count("ACTIVE")} active now</span>
          <span className="rounded-[5px] bg-emerald-100 px-2.5 py-1 text-emerald-800">{inTransit} on the road</span>
          <span className="rounded-[5px] bg-neutral-100 px-2.5 py-1">{trips.length} total</span>
        </div>
      </div>

      <div role="tablist" aria-label="Trip filter" className="mt-3 flex gap-1 border-b border-[#E2E8F0]">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            role="tab"
            type="button"
            aria-selected={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`relative px-3 py-2 text-xs font-bold ${filter === f.id ? "text-[#111111]" : "text-neutral-500 hover:text-[#111111]"}`}
          >
            {f.label} <span className="ml-1 text-neutral-400">{count(f.id)}</span>
            {filter === f.id && <motion.span layoutId="trip-tab" className="absolute inset-x-2 -bottom-px h-[3px] bg-[#F5C400]" />}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="mt-4 text-sm text-neutral-500">No trips in this view.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          <AnimatePresence initial={false} mode="popLayout">
            {shown.map((t) => (
              <motion.div
                key={t.trip_id}
                layout={!reduce}
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0 }}
                transition={{ duration: 0.16 }}
              >
                <TripCard
                  trip={t}
                  loads={consignments.filter((c) => c.assigned_trip_id === t.trip_id)}
                  driver={byDriver.get(t.driver_id)}
                  open={openId === t.trip_id}
                  onToggle={() => setOpenId((cur) => (cur === t.trip_id ? null : t.trip_id))}
                />
              </motion.div>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
});

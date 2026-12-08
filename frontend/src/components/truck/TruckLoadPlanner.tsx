"use client";

import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import {
  CompartmentId,
  LoadItem,
  Placement,
  TruckProfile,
  formatInr,
  formatKg,
  planLoads,
} from "@/lib/loadPlanner";
import { TruckLoadView } from "./TruckLoadView";

export interface PlannerItem extends LoadItem {
  rate?: number;
}

interface Props {
  truck: TruckProfile;
  booked: Placement[];
  items?: PlannerItem[];
  selectedIds?: number[];
  onToggle?: (id: number) => void;
  readOnly?: boolean;
  heightClass?: string;
}

const STATE_LABEL = { FREE: "Free", PARTIAL: "Partly loaded", FULL: "Full" } as const;

export function TruckLoadPlanner({
  truck,
  booked,
  items = [],
  selectedIds = [],
  onToggle,
  readOnly = false,
  heightClass = "h-[250px] sm:h-[340px]",
}: Props) {
  const [selectedBay, setSelectedBay] = useState<CompartmentId | null>(null);

  const chosen = useMemo(
    () => items.filter((i) => selectedIds.includes(i.id)),
    [items, selectedIds]
  );
  const plan = useMemo(() => planLoads(truck, booked, chosen), [truck, booked, chosen]);

  const { capacityKg, bookedKg, addedKg, freeKg } = plan.totals;
  const bookedPct = (bookedKg / capacityKg) * 100;
  const addedPct = (addedKg / capacityKg) * 100;
  const bay = plan.views.find((v) => v.id === selectedBay) ?? null;
  const bayItems = bay
    ? plan.placements.filter((p) => p.compartmentId === bay.id)
    : [];
  const unplacedIds = new Set(plan.unplaced.map((u) => u.id));

  return (
    <div className="space-y-4">
      {/* Payload bar */}
      <div className="rounded-xl border border-[#111111]/12 bg-white p-4">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Total payload
          </span>
          <span className="num text-sm font-semibold">
            {formatInr(bookedKg + addedKg)} / {formatInr(capacityKg)} kg
          </span>
        </div>
        <div
          className="mt-2 flex h-3 overflow-hidden rounded-full bg-[#111111]/8"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={capacityKg}
          aria-valuenow={bookedKg + addedKg}
          aria-label="Truck payload used"
        >
          <div className="bg-[#F5C400]" style={{ width: `${bookedPct}%` }} />
          <div className="bg-[#111111]" style={{ width: `${addedPct}%` }} />
        </div>
        <div className="mt-2 flex items-center justify-between text-xs text-neutral-600">
          <span>
            <span className="num font-semibold text-[#16A34A]">{formatKg(freeKg)}</span> free
          </span>
          <span>
            {truck.model} · <span className="num">{truck.reg}</span>
          </span>
        </div>
      </div>

      {/* 3D truck */}
      <div className="overflow-hidden rounded-xl border border-[#111111]/12 bg-white">
        <TruckLoadView
          className={`w-full ${heightClass} touch-none`}
          views={plan.views}
          selectedId={selectedBay}
          onSelect={(id) => setSelectedBay((cur) => (cur === id ? null : id))}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#111111]/10 px-4 py-2.5 text-[11px] text-neutral-600">
          <Legend swatch="border border-[#16A34A] bg-[#16A34A]/40" label="Free" />
          <Legend swatch="bg-[#F5C400]" label="Booked" />
          <Legend swatch="bg-[#111111]" label="Adding now" />
          <Legend swatch="bg-[#DC2626]" label="Full" />
          <span className="ml-auto text-[11px] text-neutral-500">Labels show free kg · drag to rotate · tap a bay</span>
        </div>
      </div>

      {/* Compartment list: also the non-3D fallback */}
      <div className="grid grid-cols-3 gap-2">
        {plan.views.map((v) => {
          const active = v.id === selectedBay;
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => setSelectedBay(active ? null : v.id)}
              aria-pressed={active}
              className={`min-h-12 rounded-lg border px-2 py-2 text-left transition-colors ${
                active
                  ? "border-[#111111] bg-[#111111] text-[#F5C400]"
                  : "border-[#111111]/12 bg-white hover:border-[#111111]/40"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold">{v.id}</span>
                <span
                  className={`h-2 w-2 rounded-full ${
                    v.state === "FULL"
                      ? "bg-[#DC2626]"
                      : v.state === "PARTIAL"
                        ? "bg-[#F5C400]"
                        : "bg-[#16A34A]"
                  }`}
                />
              </div>
              <div className="num mt-0.5 text-[11px] opacity-80">
                {v.state === "FULL" ? "full" : `${formatInr(v.freeKg)} kg free`}
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected bay detail */}
      {bay && (
        <div className="rounded-xl border border-[#111111] bg-white p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-bold">
                Compartment {bay.id}
                <span className="ml-2 text-xs font-medium text-neutral-500">
                  {bay.deck === "LOWER" ? "Lower deck" : "Upper deck"} · {STATE_LABEL[bay.state]}
                </span>
              </h3>
              <p className="mt-1 text-sm text-neutral-600">
                Free{" "}
                <span className="num font-semibold text-[#16A34A]">{formatKg(bay.freeKg)}</span> ·{" "}
                <span className="num">~{bay.freeVolumeM3} m³</span> of{" "}
                <span className="num">{formatKg(bay.capacityKg)}</span>
              </p>
            </div>
          </div>
          <dl className="num mt-3 grid grid-cols-3 gap-2 text-center text-xs">
            <Stat label="Booked" value={formatInr(bay.bookedKg)} />
            <Stat label="Adding" value={formatInr(bay.addedKg)} />
            <Stat label="Free" value={formatInr(bay.freeKg)} />
          </dl>
          {bayItems.length > 0 && (
            <ul className="mt-3 space-y-1 text-xs text-neutral-700">
              {bayItems.map((p) => {
                const it = items.find((i) => i.id === p.consignmentId);
                return (
                  <li key={`${p.consignmentId}-${p.kg}`} className="flex justify-between gap-3">
                    <span className="truncate">{it?.title ?? `Consignment #${p.consignmentId}`}</span>
                    <span className="num shrink-0 font-semibold">{formatInr(p.kg)} kg</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Loads the driver can take */}
      {!readOnly && items.length > 0 && (
        <div className="rounded-xl border border-[#111111]/12 bg-white">
          <div className="border-b border-[#111111]/10 px-4 py-3">
            <h3 className="font-display text-base font-bold">Loads available on your route</h3>
            <p className="text-xs text-neutral-600">
              Tick what you want to carry. We place it in the best-fitting bay.
            </p>
          </div>
          <ul className="divide-y divide-[#111111]/8">
            {items.map((it) => {
              const on = selectedIds.includes(it.id);
              const blocked = on && unplacedIds.has(it.id);
              const wasSplit = on && plan.split.includes(it.id);
              const where = plan.placements
                .filter((p) => p.consignmentId === it.id)
                .map((p) => p.compartmentId)
                .join(" + ");
              return (
                <li key={it.id}>
                  <label className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-3">
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={on}
                      onChange={() => onToggle?.(it.id)}
                    />
                    <span
                      aria-hidden
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${
                        on ? "border-[#111111] bg-[#111111] text-[#F5C400]" : "border-[#111111]/30"
                      } peer-focus-visible:ring-2 peer-focus-visible:ring-[#F5C400] peer-focus-visible:ring-offset-2`}
                    >
                      {on && <Check className="h-4 w-4" strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{it.title}</span>
                      <span className="num block text-xs text-neutral-600">
                        {formatInr(it.weightKg)} kg
                        {on && where && !blocked && (
                          <span className="ml-2 rounded bg-[#111111] px-1.5 py-0.5 text-[10px] font-bold text-[#F5C400]">
                            → {where}
                            {wasSplit ? " (split)" : ""}
                          </span>
                        )}
                        {blocked && (
                          <span className="ml-2 rounded bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-bold text-white">
                            No space left
                          </span>
                        )}
                      </span>
                    </span>
                    {it.rate != null && (
                      <span className="num shrink-0 text-sm font-semibold">₹{formatInr(it.rate)}</span>
                    )}
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`inline-block h-2.5 w-2.5 rounded-sm ${swatch}`} />
      {label}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-[#FAFAF7] px-2 py-2">
      <dt className="text-[10px] font-sans uppercase tracking-wide text-neutral-500">{label}</dt>
      <dd className="mt-0.5 font-semibold">{value} kg</dd>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import { TruckLoadPlanner, type PlannerItem } from "@/components/truck/TruckLoadPlanner";
import { BOOKED_PLACEMENTS } from "@/lib/driverMock";
import { DEFAULT_TRUCK } from "@/lib/loadPlanner";

/** Public demo: a returning truck, 14,200 kg already booked. Tick a load to see where it goes. */
const DEMO_LOADS: PlannerItem[] = [
  { id: 901, title: "Your load · hardware pallets", weightKg: 850, rate: 2100 },
  { id: 902, title: "Glassware cartons", weightKg: 500, rate: 1450 },
  { id: 903, title: "Textile bales", weightKg: 1100, rate: 2800 },
];

export function LandingTruck() {
  const [selected, setSelected] = useState<number[]>([901]);
  const toggle = useMemo(
    () => (id: number) =>
      setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id])),
    []
  );
  return (
    <TruckLoadPlanner
      truck={DEFAULT_TRUCK}
      booked={BOOKED_PLACEMENTS}
      items={DEMO_LOADS}
      selectedIds={selected}
      onToggle={toggle}
    />
  );
}

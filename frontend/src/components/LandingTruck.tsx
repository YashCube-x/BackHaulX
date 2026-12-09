"use client";

import { useMemo, useState } from "react";
import { TruckLoadPlanner, type PlannerItem } from "@/components/truck/TruckLoadPlanner";
import { DEFAULT_TRUCK, type Placement } from "@/lib/loadPlanner";

/** Illustrative only: cargo already on the showcased truck (14,200 kg of 18,000 kg). */
const SHOWCASE_BOOKED: Placement[] = [
  { consignmentId: 1, compartmentId: "L1", kg: 3600 },
  { consignmentId: 2, compartmentId: "L2", kg: 3600 },
  { consignmentId: 3, compartmentId: "L3", kg: 3200 },
  { consignmentId: 4, compartmentId: "U1", kg: 2400 },
  { consignmentId: 5, compartmentId: "U2", kg: 1400 },
];

/** Landing showcase (static, not API data): a returning truck, 14,200 kg already booked. Tick a load to see where it goes. */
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
      booked={SHOWCASE_BOOKED}
      items={DEMO_LOADS}
      selectedIds={selected}
      onToggle={toggle}
    />
  );
}

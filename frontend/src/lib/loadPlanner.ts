/**
 * Truck load planner: 6 compartments (3 lower deck + 3 upper deck).
 *
 * Client-side only. Nothing here is part of API_CONTRACTS.md: the backend still
 * sees plain consignments (`weight_kg`). If the compartment layout ever needs
 * to be persisted, it must go through a contract PR first.
 *
 * Layout (side view, cab on the left):
 *
 *      U1   U2   U3      upper deck (lighter cargo)
 *      L1   L2   L3      lower deck (heavier cargo)
 *    [cab]
 */

export type Deck = "LOWER" | "UPPER";
export type CompartmentId = "L1" | "L2" | "L3" | "U1" | "U2" | "U3";
export type CompartmentState = "FREE" | "PARTIAL" | "FULL";

export interface CompartmentSpec {
  id: CompartmentId;
  deck: Deck;
  /** 0 = nearest the cab, 2 = nearest the rear door */
  slot: 0 | 1 | 2;
  capacityKg: number;
  volumeM3: number;
}

export interface TruckProfile {
  reg: string;
  model: string;
  compartments: CompartmentSpec[];
}

/** 18 t truck: lower deck carries 3,600 kg per bay, upper deck 2,400 kg per bay. */
export const DEFAULT_TRUCK: TruckProfile = {
  reg: "UP-80-BT-4921",
  model: "Tata Prima 18T",
  compartments: [
    { id: "L1", deck: "LOWER", slot: 0, capacityKg: 3600, volumeM3: 7 },
    { id: "L2", deck: "LOWER", slot: 1, capacityKg: 3600, volumeM3: 7 },
    { id: "L3", deck: "LOWER", slot: 2, capacityKg: 3600, volumeM3: 7 },
    { id: "U1", deck: "UPPER", slot: 0, capacityKg: 2400, volumeM3: 5 },
    { id: "U2", deck: "UPPER", slot: 1, capacityKg: 2400, volumeM3: 5 },
    { id: "U3", deck: "UPPER", slot: 2, capacityKg: 2400, volumeM3: 5 },
  ],
};

export interface Placement {
  consignmentId: number;
  compartmentId: CompartmentId;
  kg: number;
}

export interface LoadItem {
  id: number;
  title: string;
  weightKg: number;
}

export interface CompartmentView extends CompartmentSpec {
  /** kg already loaded / locked in (cannot be moved) */
  bookedKg: number;
  /** kg the driver is about to add (current selection) */
  addedKg: number;
  usedKg: number;
  freeKg: number;
  /** free volume estimated in proportion to free weight */
  freeVolumeM3: number;
  state: CompartmentState;
}

export interface PlanResult {
  views: CompartmentView[];
  placements: Placement[];
  /** items that could not be placed anywhere (not enough total free space) */
  unplaced: LoadItem[];
  /** items that had to be split across more than one compartment */
  split: number[];
  totals: {
    capacityKg: number;
    bookedKg: number;
    addedKg: number;
    freeKg: number;
  };
}

const FULL_THRESHOLD = 0.98;

export function totalCapacityKg(truck: TruckProfile): number {
  return truck.compartments.reduce((s, c) => s + c.capacityKg, 0);
}

function stateOf(usedKg: number, capacityKg: number): CompartmentState {
  if (usedKg <= 0) return "FREE";
  return usedKg / capacityKg >= FULL_THRESHOLD ? "FULL" : "PARTIAL";
}

/**
 * Place `items` into whatever space is left after `booked` placements.
 *
 * Rules:
 *  1. Booked cargo never moves (it is already physically loaded).
 *  2. Heaviest item first.
 *  3. Best fit: the single compartment that fits the item with the least space
 *     left over; ties go to the lower deck (heavy things low).
 *  4. If no single compartment fits, the item is split across compartments
 *     (lower deck first) as long as the truck has enough total free space.
 *  5. Otherwise the item is reported as unplaced. Nothing is ever overfilled.
 */
export function planLoads(
  truck: TruckProfile,
  booked: Placement[],
  items: LoadItem[]
): PlanResult {
  const used = new Map<CompartmentId, number>();
  const added = new Map<CompartmentId, number>();
  for (const c of truck.compartments) {
    used.set(c.id, 0);
    added.set(c.id, 0);
  }
  for (const p of booked) {
    used.set(p.compartmentId, (used.get(p.compartmentId) ?? 0) + p.kg);
  }

  const free = (c: CompartmentSpec) => c.capacityKg - (used.get(c.id) ?? 0);
  const placements: Placement[] = [];
  const unplaced: LoadItem[] = [];
  const split: number[] = [];

  const order = [...items].sort((a, b) => b.weightKg - a.weightKg || a.id - b.id);

  for (const item of order) {
    const fits = truck.compartments
      .filter((c) => free(c) >= item.weightKg)
      .sort((a, b) => {
        const leftA = free(a) - item.weightKg;
        const leftB = free(b) - item.weightKg;
        if (leftA !== leftB) return leftA - leftB;
        if (a.deck !== b.deck) return a.deck === "LOWER" ? -1 : 1;
        return a.slot - b.slot;
      });

    if (fits.length > 0) {
      const c = fits[0];
      used.set(c.id, (used.get(c.id) ?? 0) + item.weightKg);
      added.set(c.id, (added.get(c.id) ?? 0) + item.weightKg);
      placements.push({ consignmentId: item.id, compartmentId: c.id, kg: item.weightKg });
      continue;
    }

    const totalFree = truck.compartments.reduce((s, c) => s + free(c), 0);
    if (totalFree < item.weightKg) {
      unplaced.push(item);
      continue;
    }

    let remaining = item.weightKg;
    const lowerFirst = [...truck.compartments].sort((a, b) => {
      if (a.deck !== b.deck) return a.deck === "LOWER" ? -1 : 1;
      return a.slot - b.slot;
    });
    for (const c of lowerFirst) {
      if (remaining <= 0) break;
      const take = Math.min(free(c), remaining);
      if (take <= 0) continue;
      used.set(c.id, (used.get(c.id) ?? 0) + take);
      added.set(c.id, (added.get(c.id) ?? 0) + take);
      placements.push({ consignmentId: item.id, compartmentId: c.id, kg: take });
      remaining -= take;
    }
    split.push(item.id);
  }

  const views: CompartmentView[] = truck.compartments.map((c) => {
    const usedKg = used.get(c.id) ?? 0;
    const addedKg = added.get(c.id) ?? 0;
    const freeKg = c.capacityKg - usedKg;
    return {
      ...c,
      bookedKg: usedKg - addedKg,
      addedKg,
      usedKg,
      freeKg,
      freeVolumeM3: Math.round(c.volumeM3 * (freeKg / c.capacityKg) * 10) / 10,
      state: stateOf(usedKg, c.capacityKg),
    };
  });

  const capacityKg = totalCapacityKg(truck);
  const bookedKg = views.reduce((s, v) => s + v.bookedKg, 0);
  const addedKg = views.reduce((s, v) => s + v.addedKg, 0);

  return {
    views,
    placements,
    unplaced,
    split,
    totals: { capacityKg, bookedKg, addedKg, freeKg: capacityKg - bookedKg - addedKg },
  };
}

/** Indian digit grouping: 1234567 -> "12,34,567" */
export function formatInr(value: number): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value);
}

export function formatKg(value: number): string {
  return `${formatInr(Math.round(value))} kg`;
}

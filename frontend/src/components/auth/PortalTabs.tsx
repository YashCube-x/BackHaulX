"use client";

import { motion } from "motion/react";
import { Package, Truck } from "lucide-react";

export type PublicPortal = "SHIPPER" | "DRIVER";

const TABS: { id: PublicPortal; label: string; Icon: typeof Truck }[] = [
  { id: "SHIPPER", label: "I send goods", Icon: Package },
  { id: "DRIVER", label: "I drive a truck", Icon: Truck },
];

/** Two-way switch between the shipper and driver sign-in / sign-up. */
export function PortalTabs({ value, onChange }: { value: PublicPortal; onChange: (v: PublicPortal) => void }) {
  return (
    <div role="tablist" aria-label="Account type" className="relative grid grid-cols-2 rounded-xl bg-[#111111]/6 p-1">
      {TABS.map(({ id, label, Icon }) => {
        const on = value === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(id)}
            className={`relative flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-bold transition-colors ${on ? "text-[#111111]" : "text-neutral-500"}`}
          >
            {on && (
              <motion.span
                layoutId="portal-pill"
                transition={{ type: "spring", visualDuration: 0.35, bounce: 0.2 }}
                className="absolute inset-0 rounded-lg bg-[#F5C400] shadow-sm"
              />
            )}
            <span className="relative flex items-center gap-2"><Icon className="h-4 w-4" /> {label}</span>
          </button>
        );
      })}
    </div>
  );
}

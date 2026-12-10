"use client";

import { Box } from "lucide-react";
import { CARGO_CATEGORIES, type CargoCategory } from "@/lib/api";

export interface CargoValue {
  category: CargoCategory;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  volumeCbm: string;
}

export const EMPTY_CARGO: CargoValue = {
  category: "GENERAL",
  lengthCm: "",
  widthCm: "",
  heightCm: "",
  volumeCbm: "",
};

const num = (v: string) => {
  const n = Number(v);
  return v.trim() !== "" && Number.isFinite(n) && n > 0 ? n : undefined;
};

/** Payload fields for the booking request. Volume is only sent when the shipper gave it directly. */
export function cargoPayload(v: CargoValue) {
  return {
    cargo_category: v.category,
    length_cm: num(v.lengthCm),
    width_cm: num(v.widthCm),
    height_cm: num(v.heightCm),
    volume_cbm: num(v.volumeCbm),
  };
}

const LABEL: Record<CargoCategory, string> = {
  GENERAL: "General",
  FOOD: "Food",
  PERISHABLE: "Perishable",
  HAZARDOUS: "Hazardous",
  FRAGILE: "Fragile",
  HEAVY_INDUSTRIAL: "Heavy industrial",
};
export const categoryLabel = (c: CargoCategory | undefined) => (c ? LABEL[c] : "");

const input =
  "w-full rounded-[8px] border border-[#E2E8F0] bg-white px-3 py-2 font-mono text-sm font-bold text-[#111111] focus:border-[#F5C400] focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40";

export function CargoFields({ value, onChange }: { value: CargoValue; onChange: (v: CargoValue) => void }) {
  const set = (patch: Partial<CargoValue>) => onChange({ ...value, ...patch });
  const l = num(value.lengthCm);
  const w = num(value.widthCm);
  const h = num(value.heightCm);
  const calc = l && w && h ? (l * w * h) / 1_000_000 : null;

  return (
    <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FAFAF7] p-3.5">
      <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#111111]">
        <Box className="h-3.5 w-3.5 text-slate-500" /> Cargo type &amp; size
        <span className="font-medium normal-case text-slate-500">(optional)</span>
      </span>

      <label htmlFor="cargo-category" className="mt-3 block text-[11px] font-bold uppercase tracking-wide text-slate-600">
        Category
      </label>
      <select
        id="cargo-category"
        value={value.category}
        onChange={(e) => set({ category: e.target.value as CargoCategory })}
        className={`${input} mt-1 font-sans`}
      >
        {CARGO_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {LABEL[c]}
          </option>
        ))}
      </select>
      {(value.category === "HAZARDOUS" || value.category === "PERISHABLE" || value.category === "FOOD") && (
        <p className="mt-1.5 text-[11px] text-slate-500">
          Only trucks that accept {LABEL[value.category].toLowerCase()} cargo will be matched.
        </p>
      )}

      <p className="mt-3 text-[11px] font-bold uppercase tracking-wide text-slate-600">Size (cm)</p>
      <div className="mt-1 grid grid-cols-3 gap-2">
        {(
          [
            ["lengthCm", "Length"],
            ["widthCm", "Width"],
            ["heightCm", "Height"],
          ] as const
        ).map(([key, label]) => (
          <input
            key={key}
            type="number"
            min={1}
            inputMode="decimal"
            aria-label={`${label} in cm`}
            placeholder={label}
            value={value[key]}
            onChange={(e) => set({ [key]: e.target.value, volumeCbm: "" } as Partial<CargoValue>)}
            className={input}
          />
        ))}
      </div>

      <label htmlFor="cargo-volume" className="mt-3 block text-[11px] font-bold uppercase tracking-wide text-slate-600">
        Or volume (m³)
      </label>
      <input
        id="cargo-volume"
        type="number"
        min={0.01}
        step="0.01"
        inputMode="decimal"
        placeholder={calc ? `${calc.toFixed(3)} (from size)` : "e.g. 1.5"}
        value={value.volumeCbm}
        onChange={(e) => set({ volumeCbm: e.target.value })}
        className={`${input} mt-1`}
      />
    </div>
  );
}

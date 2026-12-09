"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Truck } from "lucide-react";

/**
 * Stands in for the testimonial card. There are no real customer testimonials yet, and inventing
 * people would be misleading, so this shows verifiable platform facts in the same card layout.
 * Swap FACTS for real customer quotes (name, role, text) once collected.
 */
const FACTS = [
  { title: "BackHaulX", role: "Pickup", text: "Every pickup is released with a geofenced OTP, so the load only moves when the shipper says so." },
  { title: "BackHaulX", role: "Tracking", text: "Live GPS from the driver's phone. Follow the truck from your own tracking link, no app needed." },
  { title: "BackHaulX", role: "Delivery", text: "Delivery closes with an OTP and a photo, so proof of delivery is on record the moment it happens." },
];

export function FactSlider() {
  const [i, setI] = useState(0);
  const f = FACTS[i];
  return (
    <div>
      <div className="relative min-h-[11rem] rounded-2xl border border-[#111111]/12 bg-white p-6 shadow-[0_18px_40px_-28px_rgba(17,17,17,0.35)]">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={i}
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16 }}
            transition={{ duration: 0.25 }}
          >
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#F5C400] text-[#111111]">
                <Truck className="h-6 w-6" />
              </span>
              <div>
                <p className="font-display text-base font-bold">{f.title}</p>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#B38F00]">{f.role}</p>
              </div>
              <span aria-hidden className="font-display ml-auto text-6xl leading-none text-[#F5C400]">&ldquo;</span>
            </div>
            <p className="mt-4 text-neutral-700">{f.text}</p>
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="mt-4 flex justify-center gap-2" role="tablist" aria-label="Slides">
        {FACTS.map((_, n) => (
          <button
            key={n}
            type="button"
            role="tab"
            aria-selected={n === i}
            aria-label={`Slide ${n + 1}`}
            onClick={() => setI(n)}
            className={`h-2.5 rounded-full transition-all ${n === i ? "w-7 bg-[#111111]" : "w-2.5 bg-[#111111]/25"}`}
          />
        ))}
      </div>
    </div>
  );
}

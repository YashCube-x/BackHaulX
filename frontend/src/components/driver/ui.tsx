"use client";

import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
export { AnimatePresence };

const EASE = [0.22, 1, 0.36, 1] as const;
const spring = { type: "spring", visualDuration: 0.3, bounce: 0.25 } as const;

/** Page-level stack: children with `Rise` stagger in on mount. */
export function Stack({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07 } } }}
    >
      {children}
    </motion.div>
  );
}

export function Rise({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      variants={{ hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE } } }}
    >
      {children}
    </motion.div>
  );
}

/** Card that pops in and out (use inside AnimatePresence). */
export function Pop({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.section
      className={className}
      initial={{ opacity: 0, y: 18, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, scale: 0.97 }}
      transition={spring}
    >
      {children}
    </motion.section>
  );
}

/** Spring toggle. */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      whileTap={{ scale: 0.92 }}
      onClick={() => onChange(!checked)}
      className={`flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors ${checked ? "bg-[#111111]" : "bg-[#111111]/25"}`}
    >
      <motion.span
        layout
        transition={spring}
        className="h-6 w-6 rounded-full bg-[#F5C400]"
        style={{ marginLeft: checked ? "auto" : 0 }}
      />
    </motion.button>
  );
}

/** Progress / bar that grows to `pct` (0-100). */
export function Bar({ pct, className = "bg-[#F5C400]" }: { pct: number; className?: string }) {
  return (
    <div className="h-2.5 overflow-hidden rounded-full bg-[#111111]/8">
      <motion.div
        className={`h-full ${className}`}
        initial={{ width: 0 }}
        animate={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        transition={{ duration: 0.9, ease: EASE, delay: 0.2 }}
      />
    </div>
  );
}

/** Button/link wrapper with press feedback. */
export const press = { whileTap: { scale: 0.97 }, transition: spring } as const;
export const MotionButton = motion.button;

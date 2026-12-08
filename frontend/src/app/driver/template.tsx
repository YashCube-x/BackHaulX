"use client";
import { motion } from "motion/react";
import type { ReactNode } from "react";

/** Re-mounts on every driver route change: gentle page transition. */
export default function DriverTemplate({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

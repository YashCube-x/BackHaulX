"use client";
import { motion } from "motion/react";
import type { ReactNode } from "react";

export function HoverLift({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      whileHover={{ y: -4, boxShadow: "0 12px 28px -12px rgba(17,17,17,0.28)" }}
      whileTap={{ scale: 0.98 }}
      transition={{ type: "spring", visualDuration: 0.25, bounce: 0.2 }}
    >
      {children}
    </motion.div>
  );
}

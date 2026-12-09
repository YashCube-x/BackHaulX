"use client";
import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

/** Honours the user's reduced-motion setting everywhere. */
export function MotionRoot({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

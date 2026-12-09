"use client";

import { animate, motion, useInView, useMotionValue, useReducedMotion, type Variants } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";

const EASE = [0.22, 1, 0.36, 1] as const;

/** Fade + rise when scrolled into view. Once only. */
export function Reveal({
  children, delay = 0, y = 24, className,
}: { children: ReactNode; delay?: number; y?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.6, ease: EASE, delay }}
    >
      {children}
    </motion.div>
  );
}

const group: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.09 } } };
const item: Variants = {
  hidden: { opacity: 0, y: 22 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE } },
};

/** Parent that staggers `StaggerItem` children as it enters view. */
export function Stagger({ children, className, as = "div" }: { children: ReactNode; className?: string; as?: "div" | "ol" | "ul" }) {
  const C = motion[as];
  return (
    <C className={className} variants={group} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-60px" }}>
      {children}
    </C>
  );
}

export function StaggerItem({ children, className, as = "div" }: { children: ReactNode; className?: string; as?: "div" | "li" }) {
  const C = motion[as];
  return <C className={className} variants={item}>{children}</C>;
}

/** Headline that reveals word by word. */
export function WordReveal({ text, className }: { text: string; className?: string }) {
  const words = text.split(" ");
  return (
    <motion.span
      className={className}
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.1 } } }}
      initial="hidden"
      animate="show"
      aria-label={text}
    >
      {words.map((w, i) => (
        <span key={i} className="inline-block overflow-hidden align-bottom" aria-hidden>
          <motion.span
            className="inline-block"
            variants={{ hidden: { y: "105%" }, show: { y: 0, transition: { duration: 0.7, ease: EASE } } }}
          >
            {w}&nbsp;
          </motion.span>
        </span>
      ))}
    </motion.span>
  );
}

/** Number that counts up when visible. Locale: en-IN. */
export function CountUp({ to, prefix = "", suffix = "", className }: { to: number; prefix?: string; suffix?: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const reduce = useReducedMotion();
  const v = useMotionValue(0);
  useEffect(() => {
    const unsub = v.on("change", (n) => {
      if (ref.current) ref.current.textContent = prefix + Math.round(n).toLocaleString("en-IN") + suffix;
    });
    if (inView) {
      if (reduce) v.set(to);
      else animate(v, to, { duration: 1.4, ease: EASE });
    }
    return unsub;
  }, [inView, to, prefix, suffix, reduce, v]);
  return <span ref={ref} className={className}>{prefix}{(0).toLocaleString("en-IN")}{suffix}</span>;
}

/** Press feedback for buttons/links. */
export const tap = { scale: 0.97 };
export const lift = { y: -4 };

"use client";

import { motion } from "motion/react";

const PATH = "M60 100 C 220 70, 420 130, 640 100 S 900 80, 1000 100";
const TOWNS = [
  { x: 60, y: 100, label: "Agra", km: "0 km" },
  { x: 330, y: 94, label: "Firozabad", km: "42 km" },
  { x: 640, y: 100, label: "Etawah", km: "130 km" },
  { x: 1000, y: 100, label: "Kanpur", km: "275 km" },
];
const TRUCKS = [
  { x: 200, free: "3,800 kg free" },
  { x: 520, free: "6,200 kg free" },
  { x: 830, free: "2,400 kg free" },
];

/** NH-19 corridor: the road draws itself, towns and free-space tags pop in. */
export function CorridorAnimated() {
  return (
    <div className="mt-6 overflow-x-auto rounded-xl border border-[#111111]/12 bg-white">
      <motion.svg
        viewBox="0 0 1060 190"
        className="min-w-[760px]"
        role="img"
        aria-label="NH-19 from Agra to Kanpur with a 15 km corridor band and returning trucks"
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: "-80px" }}
      >
        <path d={PATH} fill="none" stroke="#FFF1B3" strokeWidth="64" strokeLinecap="round" />
        <motion.path
          d={PATH} fill="none" stroke="#111111" strokeWidth="5" strokeLinecap="round"
          variants={{ hidden: { pathLength: 0 }, show: { pathLength: 1, transition: { duration: 1.6, ease: [0.22, 1, 0.36, 1] } } }}
        />
        <path d={PATH} fill="none" stroke="#F5C400" strokeWidth="2" strokeDasharray="10 12" strokeLinecap="round" />
        {TOWNS.map((t, i) => (
          <motion.g
            key={t.label}
            variants={{ hidden: { opacity: 0, scale: 0.6 }, show: { opacity: 1, scale: 1, transition: { delay: 0.3 + i * 0.4, type: "spring", visualDuration: 0.4, bounce: 0.3 } } }}
            style={{ transformOrigin: `${t.x}px ${t.y}px` }}
          >
            <circle cx={t.x} cy={t.y} r="9" fill="#fff" stroke="#111111" strokeWidth="4" />
            <text x={t.x} y="160" textAnchor="middle" fontSize="15" fontWeight="700" fill="#111111">{t.label}</text>
            <text x={t.x} y="178" textAnchor="middle" fontSize="12" fill="#6B6B66">{t.km}</text>
          </motion.g>
        ))}
        {TRUCKS.map((t, i) => (
          <motion.g
            key={t.x}
            variants={{ hidden: { opacity: 0, y: -14 }, show: { opacity: 1, y: 0, transition: { delay: 1.1 + i * 0.25, duration: 0.5, ease: [0.22, 1, 0.36, 1] } } }}
          >
            <g transform={`translate(${t.x},0)`}>
              <rect x="-48" y="18" width="96" height="26" rx="6" fill="#111111" />
              <text x="0" y="35" textAnchor="middle" fontSize="12" fontWeight="600" fill="#F5C400">{t.free}</text>
              <path d="M0 44 V 84" stroke="#111111" strokeWidth="2" />
              <circle cx="0" cy="92" r="6" fill="#16A34A" stroke="#fff" strokeWidth="2" />
            </g>
          </motion.g>
        ))}
      </motion.svg>
    </div>
  );
}

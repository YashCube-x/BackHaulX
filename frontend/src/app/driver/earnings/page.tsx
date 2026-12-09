"use client";

import { useDriver } from "@/components/driver/DriverContext";
import { EARNINGS_LEDGER, WEEK_EARNINGS } from "@/lib/driverMock";
import { formatInr } from "@/lib/loadPlanner";
import { Rise, Stack } from "@/components/driver/ui";
import { CountUp } from "@/components/motion/primitives";
import { motion } from "motion/react";

export default function EarningsPage() {
  const { advanceAmount } = useDriver();
  const today = WEEK_EARNINGS[WEEK_EARNINGS.length - 1].amount + (advanceAmount ?? 0);
  const week = WEEK_EARNINGS.reduce((s, d) => s + d.amount, 0) + (advanceAmount ?? 0);
  const max = Math.max(...WEEK_EARNINGS.map((d) => d.amount), today);

  return (
    <Stack className="space-y-5">
      <Rise><h1 className="font-display text-2xl font-extrabold">Earnings</h1></Rise>

      <Rise><div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-[#F5C400] p-4">
          <p className="text-xs font-bold uppercase tracking-wide">Today</p>
          <p className="num mt-1 text-2xl font-bold"><CountUp to={today} prefix="₹" /></p>
        </div>
        <div className="rounded-xl border border-[#111111]/12 bg-white p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-neutral-500">Last 7 days</p>
          <p className="num mt-1 text-2xl font-bold"><CountUp to={week} prefix="₹" /></p>
        </div>
      </div></Rise>

      <Rise><section className="rounded-xl border border-[#111111]/12 bg-white p-4" aria-label="Earnings by day">
        <div className="flex h-32 items-end gap-2">
          {WEEK_EARNINGS.map((d, i) => {
            const amt = i === WEEK_EARNINGS.length - 1 ? today : d.amount;
            return (
              <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
                <motion.div
                  className={`w-full rounded-t ${i === WEEK_EARNINGS.length - 1 ? "bg-[#F5C400]" : "bg-[#111111]"}`}
                  initial={{ height: 0 }}
                  animate={{ height: `${(amt / max) * 100}%` }}
                  transition={{ duration: 0.8, delay: 0.15 + i * 0.07, ease: [0.22, 1, 0.36, 1] }}
                  title={`₹${formatInr(amt)}`}
                />
                <span className="font-mono text-[10px] text-neutral-500">{d.day}</span>
              </div>
            );
          })}
        </div>
      </section></Rise>

      <Rise><section>
        <h2 className="mb-2 font-display text-lg font-bold">Ledger</h2>
        <ul className="divide-y divide-[#111111]/8 rounded-xl border border-[#111111]/12 bg-white">
          {advanceAmount != null && (
            <LedgerRow label="Advance · just now" when="Now" amount={advanceAmount} />
          )}
          {EARNINGS_LEDGER.map((r) => (
            <LedgerRow key={r.id} label={r.label} when={r.when} amount={r.amount} />
          ))}
        </ul>
      </section></Rise>
    </Stack>
  );
}

function LedgerRow({ label, when, amount }: { label: string; when: string; amount: number }) {
  return (
    <li className="flex min-h-14 items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{label}</p>
        <p className="text-xs text-neutral-500">{when}</p>
      </div>
      <span className="num shrink-0 text-sm font-bold text-[#16A34A]">+ ₹{formatInr(amount)}</span>
    </li>
  );
}

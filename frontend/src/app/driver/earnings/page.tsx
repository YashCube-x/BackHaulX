"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { useDriver } from "@/components/driver/DriverContext";
import { EARNINGS_LEDGER, WEEK_EARNINGS } from "@/lib/driverMock";
import { LedgerEntry, api, isMockMode } from "@/lib/api";
import { formatInr } from "@/lib/loadPlanner";
import { Rise, Stack } from "@/components/driver/ui";
import { CountUp } from "@/components/motion/primitives";

interface Row { id: string; label: string; when: string; amount: number }
interface Day { day: string; amount: number }

const PAYOUTS = new Set(["DRIVER_ADVANCE_60", "DRIVER_SETTLEMENT_40"]);
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Live ledger -> rows for the list and the last 7 calendar days for the chart. */
function fromLedger(entries: LedgerEntry[]): { rows: Row[]; week: Day[] } {
  const payouts = entries.filter((e) => PAYOUTS.has(e.event_type));
  const rows = payouts.map((e) => ({
    id: String(e.id),
    label: `${e.event_type === "DRIVER_ADVANCE_60" ? "60% advance" : "Settlement"}${e.consignment_id ? ` · #${e.consignment_id}` : ""}`,
    when: new Date(e.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
    amount: e.amount_inr,
  }));
  const week: Day[] = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const amount = payouts
      .filter((e) => dayKey(new Date(e.created_at)) === dayKey(d))
      .reduce((s, e) => s + e.amount_inr, 0);
    return { day: d.toLocaleDateString("en-IN", { weekday: "short" }), amount };
  });
  return { rows, week };
}

export default function EarningsPage() {
  const { advanceAmount } = useDriver();
  // null until we know whether this is demo or live (avoids a server/client mismatch).
  const [live, setLive] = useState<boolean | null>(null);
  const [entries, setEntries] = useState<LedgerEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    setEntries(null);
    try {
      setEntries(await api.getLedger());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load earnings.");
    }
  }, []);

  useEffect(() => {
    const isLive = !isMockMode();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read browser-only storage after hydration
    setLive(isLive);
    if (isLive) void load();
  }, [load]);

  const { rows, week } = useMemo(() => {
    if (live === false) {
      const demoRows: Row[] = EARNINGS_LEDGER.map((r) => ({ id: r.id, label: r.label, when: r.when, amount: r.amount }));
      if (advanceAmount != null) demoRows.unshift({ id: "adv", label: "Advance · just now", when: "Now", amount: advanceAmount });
      const w = WEEK_EARNINGS.map((d, i) => (i === WEEK_EARNINGS.length - 1 ? { ...d, amount: d.amount + (advanceAmount ?? 0) } : d));
      return { rows: demoRows, week: w };
    }
    return entries ? fromLedger(entries) : { rows: [] as Row[], week: [] as Day[] };
  }, [live, entries, advanceAmount]);

  const loading = live === null || (live && entries === null && !error);
  const today = week.length ? week[week.length - 1].amount : 0;
  const total = week.reduce((s, d) => s + d.amount, 0);
  const max = Math.max(...week.map((d) => d.amount), 1);

  return (
    <Stack className="space-y-5">
      <Rise><h1 className="font-display text-2xl font-extrabold">Earnings</h1></Rise>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/8 p-3 text-sm text-[#991B1B]">
          <span>{error}</span>
          <button type="button" onClick={() => void load()} className="min-h-11 shrink-0 rounded-lg border border-[#991B1B] px-3 font-bold">
            Retry
          </button>
        </div>
      )}

      <Rise><div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-[#F5C400] p-4">
          <p className="text-xs font-bold uppercase tracking-wide">Today</p>
          <p className="num mt-1 text-2xl font-bold">{loading ? "…" : <CountUp to={today} prefix="₹" />}</p>
        </div>
        <div className="rounded-xl border border-[#111111]/12 bg-white p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-neutral-500">Last 7 days</p>
          <p className="num mt-1 text-2xl font-bold">{loading ? "…" : <CountUp to={total} prefix="₹" />}</p>
        </div>
      </div></Rise>

      {!loading && week.length > 0 && (
        <Rise><section className="rounded-xl border border-[#111111]/12 bg-white p-4" aria-label="Earnings by day">
          <div className="flex h-32 items-end gap-2">
            {week.map((d, i) => (
              <div key={`${d.day}-${i}`} className="flex flex-1 flex-col items-center gap-1">
                <motion.div
                  className={`w-full rounded-t ${i === week.length - 1 ? "bg-[#F5C400]" : "bg-[#111111]"}`}
                  initial={{ height: 0 }}
                  animate={{ height: `${(d.amount / max) * 100}%` }}
                  transition={{ duration: 0.8, delay: 0.15 + i * 0.07, ease: [0.22, 1, 0.36, 1] }}
                  title={`₹${formatInr(d.amount)}`}
                />
                <span className="font-mono text-[10px] text-neutral-500">{d.day}</span>
              </div>
            ))}
          </div>
        </section></Rise>
      )}

      <Rise><section>
        <h2 className="mb-2 font-display text-lg font-bold">Ledger</h2>
        {loading ? (
          <p className="rounded-xl border border-[#111111]/12 bg-white p-4 text-sm text-neutral-600" role="status">Loading…</p>
        ) : rows.length === 0 && !error ? (
          <p className="rounded-xl border border-dashed border-[#111111]/30 bg-white p-4 text-sm text-neutral-700">
            No payouts yet. Your advance and settlement show up here after a trip.
          </p>
        ) : (
          <ul className="divide-y divide-[#111111]/8 rounded-xl border border-[#111111]/12 bg-white">
            {rows.map((r) => (
              <LedgerRow key={r.id} label={r.label} when={r.when} amount={r.amount} />
            ))}
          </ul>
        )}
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

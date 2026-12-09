"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { CircleUser, Home, Route, Truck, Wallet, RefreshCw } from "lucide-react";
import { DriverProvider, useDriver } from "./DriverContext";
import { usePullToRefresh } from "./usePullToRefresh";

const TABS = [
  { href: "/driver", label: "Home", Icon: Home },
  { href: "/driver/trips", label: "Trips", Icon: Route },
  { href: "/driver/earnings", label: "Earnings", Icon: Wallet },
  { href: "/driver/profile", label: "Profile", Icon: CircleUser },
] as const;

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { refresh, online } = useDriver();
  const { pull, refreshing, ready } = usePullToRefresh(refresh);

  useEffect(() => {
    document.documentElement.classList.add("driver-shell");
    return () => document.documentElement.classList.remove("driver-shell");
  }, []);

  return (
    <div className="mx-auto min-h-screen max-w-md bg-[#FAFAF7]">
      {/* Pull-to-refresh indicator */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed left-0 right-0 top-0 z-40 flex justify-center safe-top"
        style={{
          transform: `translateY(${refreshing ? 8 : Math.max(0, pull - 36)}px)`,
          opacity: refreshing || pull > 10 ? 1 : 0,
          transition: pull === 0 || refreshing ? "all 200ms ease" : "none",
        }}
      >
        <span className="mt-2 inline-flex items-center gap-2 rounded-full bg-[#111111] px-3 py-1.5 font-mono text-[11px] font-semibold text-[#F5C400]">
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          {refreshing ? "Refreshing" : ready ? "Release to refresh" : "Pull to refresh"}
        </span>
      </div>

      {/* Top bar */}
      <header className="safe-top sticky top-0 z-30 border-b border-[#111111]/10 bg-[#F5C400]">
        <div className="flex h-14 items-center justify-between px-4">
          <Link href="/driver" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#111111] text-[#F5C400]">
              <Truck className="h-4 w-4" />
            </span>
            <span className="font-display text-lg font-extrabold">BackHaulX</span>
          </Link>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              online
                ? "border-[#111111]/20 bg-white text-[#111111]"
                : "border-[#111111]/20 bg-[#111111]/10 text-neutral-700"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${online ? "bg-[#16A34A]" : "bg-neutral-500"}`} />
            {online ? "Online" : "Offline"}
          </span>
        </div>
      </header>

      <main className="px-4 pb-28 pt-4">{children}</main>

      {/* Bottom navigation */}
      <nav
        aria-label="Driver navigation"
        className="safe-bottom fixed bottom-0 left-1/2 z-40 w-full max-w-md -translate-x-1/2 border-t border-[#111111]/12 bg-white"
      >
        <ul className="grid grid-cols-4">
          {TABS.map(({ href, label, Icon }) => {
            const active = href === "/driver" ? pathname === "/driver" : pathname.startsWith(href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className="relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-transform active:scale-90"
                >
                  {active && (
                    <motion.span
                      layoutId="nav-pill"
                      transition={{ type: "spring", visualDuration: 0.35, bounce: 0.2 }}
                      className="absolute left-1/2 top-0 h-1 w-10 -translate-x-1/2 rounded-b bg-[#F5C400]"
                    />
                  )}
                  <Icon
                    className={`h-5 w-5 ${active ? "text-[#111111]" : "text-neutral-500"}`}
                    strokeWidth={active ? 2.5 : 2}
                  />
                  <span className={active ? "text-[#111111]" : "text-neutral-500"}>{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

export function DriverShell({ children }: { children: ReactNode }) {
  return (
    <DriverProvider>
      <Shell>{children}</Shell>
    </DriverProvider>
  );
}

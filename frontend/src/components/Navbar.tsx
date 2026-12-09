"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Truck, Menu, X, LogOut, Sparkles, Radio } from "lucide-react";
import {
  AuthUser,
  clearAuthSession,
  getStoredUser,
  isMockMode,
  setMockMode,
} from "@/lib/api";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [demoMode, setDemoMode] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setUser(getStoredUser());
    setDemoMode(isMockMode());

    const onAuthChange = () => setUser(getStoredUser());
    const onMockChange = () => setDemoMode(isMockMode());

    window.addEventListener("backhaulx:auth-change", onAuthChange);
    window.addEventListener("backhaulx:mock-change", onMockChange);
    return () => {
      window.removeEventListener("backhaulx:auth-change", onAuthChange);
      window.removeEventListener("backhaulx:mock-change", onMockChange);
    };
  }, []);

  const handleToggleDemo = () => {
    const next = !demoMode;
    setMockMode(next);
    setDemoMode(next);
  };

  const handleLogout = () => {
    clearAuthSession();
    setUser(null);
    router.push("/login");
  };

  const navLinkClass = (href: string) =>
    `px-3.5 py-1.5 rounded-full text-sm font-semibold transition-all ${
      pathname === href
        ? "bg-[#111827] text-white shadow-xs"
        : "text-slate-600 hover:text-[#111827] hover:bg-slate-100"
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F9C935] text-[#111827] shadow-xs ring-1 ring-amber-400/50">
              <Truck className="h-5 w-5 stroke-[2.25]" />
            </span>
            <span className="text-lg font-extrabold tracking-tight text-[#111827]">
              BackHaul
              <span className="ml-0.5 rounded bg-[#F9C935] px-1 py-0.5 text-sm font-black text-[#111827]">
                X
              </span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1.5 md:flex">
            <Link href="/" className={navLinkClass("/")}>
              Rate Calculator
            </Link>
            <Link href="/shipper" className={navLinkClass("/shipper")}>
              MSME Shipper Portal
            </Link>
          </nav>
        </div>

        <div className="hidden items-center gap-3 md:flex">
          <button
            type="button"
            onClick={handleToggleDemo}
            title="Toggle Demo / Mock API Mode ON or OFF"
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
              demoMode
                ? "border-[#F9C935] bg-[#FEF9C3] text-[#111827] shadow-xs"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            {demoMode ? (
              <>
                <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                Demo Mode: ON
              </>
            ) : (
              <>
                <Radio className="h-3.5 w-3.5 text-[#10B981]" />
                Demo Mode: OFF
              </>
            )}
          </button>

          {user ? (
            <div className="flex items-center gap-2.5">
              <span className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-1.5 text-xs font-semibold text-[#111827]">
                {user.name}{" "}
                <span className="ml-1.5 rounded-full bg-[#F9C935] px-2 py-0.5 font-mono text-[10px] font-bold text-[#111827]">
                  {user.role}
                </span>
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-[#111827]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Logout
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="rounded-full px-4 py-1.5 text-sm font-semibold text-[#111827] hover:bg-slate-100"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="rounded-full bg-[#F9C935] px-4 py-1.5 text-sm font-bold text-[#111827] shadow-xs transition-colors hover:bg-[#FFCA20]"
              >
                Get Started
              </Link>
            </div>
          )}
        </div>

        <button
          type="button"
          className="rounded-lg p-2 text-[#111827] hover:bg-slate-100 md:hidden"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Toggle navigation"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#E2E8F0] bg-white px-4 py-3 md:hidden">
          <div className="flex flex-col gap-2">
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              className={navLinkClass("/")}
            >
              Rate Calculator
            </Link>
            <Link
              href="/shipper"
              onClick={() => setMobileOpen(false)}
              className={navLinkClass("/shipper")}
            >
              MSME Shipper Portal
            </Link>
            <button
              type="button"
              onClick={handleToggleDemo}
              className={`flex items-center justify-between rounded-xl border px-3.5 py-2 text-xs font-bold ${
                demoMode
                  ? "border-[#F9C935] bg-[#FEF9C3] text-[#111827]"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              <span>Demo / Mock API Mode</span>
              <span className="font-mono">{demoMode ? "ON" : "OFF"}</span>
            </button>
            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-left text-sm font-semibold text-rose-600"
              >
                Logout ({user.name})
              </button>
            ) : (
              <div className="flex gap-2 pt-1">
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-full border border-[#E2E8F0] py-2 text-center text-sm font-semibold text-[#111827]"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-full bg-[#F9C935] py-2 text-center text-sm font-bold text-[#111827]"
                >
                  Register
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

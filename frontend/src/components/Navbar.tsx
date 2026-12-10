"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Truck, Menu, X, LogOut } from "lucide-react";
import {
  api,
  AuthUser,
  getStoredUser,
} from "@/lib/api";
import { homeFor } from "@/lib/roles";
import { ConfirmLogout } from "@/components/ConfirmLogout";

const SITE_LINKS = [
  { label: "Home", href: "/" },
  { label: "How it works", href: "/#how-h" },
  { label: "Services", href: "/#services" },
  { label: "Track", href: "/#track" },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [sessionUser, setUser] = useState<AuthUser | null>(null);
  // On sign-in / register pages show the signed-out header, even if an old session is still stored.
  const authPage = pathname === "/login" || pathname === "/register";
  const user = authPage ? null : sessionUser;
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read browser-only storage after hydration
    setUser(getStoredUser());

    const onAuthChange = () => setUser(getStoredUser());

    window.addEventListener("backhaulx:auth-change", onAuthChange);
    return () => {
      window.removeEventListener("backhaulx:auth-change", onAuthChange);
    };
  }, []);

  const [confirmOut, setConfirmOut] = useState(false);
  const handleLogout = () => {
    setMobileOpen(false);
    setConfirmOut(true);
  };
  const doLogout = () => {
    setConfirmOut(false);
    void api.logout();
    setUser(null);
    router.push("/login");
  };

  const navLinkClass = (href: string) =>
    `px-3.5 py-2 rounded-lg text-sm font-semibold transition-all ${
      pathname === href
        ? "bg-[#111111] text-white shadow-xs"
        : "text-neutral-600 hover:text-[#111111] hover:bg-[#F5C400]/30"
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F5C400] text-[#111111] shadow-xs ring-1 ring-amber-400/50">
              <Truck className="h-5 w-5 stroke-[2.25]" />
            </span>
            <span className="text-lg font-extrabold tracking-tight text-[#111111]">
              BackHaul
              <span className="ml-0.5 rounded bg-[#F5C400] px-1 py-0.5 text-sm font-black text-[#111111]">
                X
              </span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1.5 md:flex">
            {user ? (
              <Link href={homeFor(user.role)} className={navLinkClass(homeFor(user.role))}>
                {user.role === "DRIVER" ? "Driver app" : user.role === "ADMIN" || user.role === "HUB_STAFF" ? "Dashboard" : "My shipments"}
              </Link>
            ) : (
              SITE_LINKS.map((l) => (
                <Link key={l.href} href={l.href} className={navLinkClass(l.href)}>
                  {l.label}
                </Link>
              ))
            )}
          </nav>
        </div>

        <div className="hidden items-center gap-3 md:flex">
          {user ? (
            <div className="flex items-center gap-2.5">
              <Link
                href={homeFor(user.role)}
                aria-label={`Open ${user.role.toLowerCase()} dashboard`}
                className="rounded-full border border-[#E2E8F0] bg-[#FAFAF7] px-3.5 py-1.5 text-xs font-semibold text-[#111111] transition hover:border-[#111111]/40 hover:bg-white"
              >
                {user.name}{" "}
                <span className="ml-1.5 rounded-full bg-[#F5C400] px-2 py-0.5 font-mono text-[10px] font-bold text-[#111111]">
                  {user.role}
                </span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-[#111111]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Logout
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="rounded-lg px-4 py-2 text-sm font-semibold text-[#111111] hover:bg-[#111111]/5"
              >
                Sign In
              </Link>
              <Link
                href="/#quote"
                className="rounded-full border border-[#111111] px-5 py-2 text-sm font-bold text-[#111111] transition-colors hover:bg-[#F5C400]"
              >
                Get a quote
              </Link>
            </div>
          )}
        </div>

        <button
          type="button"
          className="rounded-lg p-2 text-[#111111] hover:bg-slate-100 md:hidden"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Toggle navigation"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#E2E8F0] bg-white px-4 py-3 md:hidden">
          <div className="flex flex-col gap-2">
            {user ? (
              <Link href={homeFor(user.role)} onClick={() => setMobileOpen(false)} className={navLinkClass(homeFor(user.role))}>
                Open my dashboard
              </Link>
            ) : (
              SITE_LINKS.map((l) => (
                <Link key={l.href} href={l.href} onClick={() => setMobileOpen(false)} className={navLinkClass(l.href)}>
                  {l.label}
                </Link>
              ))
            )}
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
                  className="flex-1 rounded-full border border-[#E2E8F0] py-2 text-center text-sm font-semibold text-[#111111]"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-full bg-[#F5C400] py-2 text-center text-sm font-bold text-[#111111]"
                >
                  Register
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
      <ConfirmLogout open={confirmOut} onCancel={() => setConfirmOut(false)} onConfirm={doLogout} />
    </header>
  );
}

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

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).slice(0, 2);
}

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  // Keep the signed-out header on the auth screens so users can switch accounts.
  const authPage = pathname === "/login" || pathname === "/register";
  const showUser = user && !authPage;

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
            {(
              SITE_LINKS.map((l) => (
                <Link key={l.href} href={l.href} className={navLinkClass(l.href)}>
                  {l.label}
                </Link>
              ))
            )}
          </nav>
        </div>

        <div className="hidden items-center gap-2.5 md:flex">
          {showUser ? (
            <>
              <Link
                href={homeFor(user.role)}
                title={`${user.name} · open ${user.role.toLowerCase().replace("_", " ")} dashboard`}
                aria-label={`Open ${user.role.toLowerCase().replace("_", " ")} dashboard`}
                className="group relative flex h-10 w-10 items-center justify-center rounded-full bg-[#111111] text-sm font-extrabold uppercase text-[#F5C400] ring-2 ring-[#F5C400] ring-offset-2 ring-offset-white transition hover:scale-105 hover:shadow-[0_6px_18px_-6px_rgba(17,17,17,0.5)]"
              >
                {initials(user.name)}
                <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" />
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                title="Log out"
                aria-label="Log out"
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-[#111111]"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-lg px-4 py-2 text-sm font-semibold text-[#111111] hover:bg-[#111111]/5"
              >
                Login
              </Link>
              <Link
                href="/register"
                className="rounded-full bg-[#F5C400] px-5 py-2 text-sm font-bold text-[#111111] shadow-xs transition-colors hover:bg-[#E6B800]"
              >
                Register
              </Link>
            </>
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
            {SITE_LINKS.map((l) => (
              <Link key={l.href} href={l.href} onClick={() => setMobileOpen(false)} className={navLinkClass(l.href)}>
                {l.label}
              </Link>
            ))}
            {showUser && user && (
              <Link href={homeFor(user.role)} onClick={() => setMobileOpen(false)} className={navLinkClass(homeFor(user.role))}>
                Open my dashboard
              </Link>
            )}
            {showUser && user ? (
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
                  Login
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

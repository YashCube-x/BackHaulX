"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Eye, EyeOff, Lock, Phone, Sparkles } from "lucide-react";
import { api, ApiError, type UserRole } from "@/lib/api";
import { homeFor, portalOf } from "@/lib/roles";
import { PortalTabs, type PublicPortal } from "@/components/auth/PortalTabs";

const COPY: Record<PublicPortal, { title: string; sub: string; demo: { id: string; pw: string }; role: UserRole }> = {
  SHIPPER: { title: "Send goods", sub: "Book loads and track them live.", demo: { id: "dispatch@agrafootwear.in", pw: "BackHaulX@2026" }, role: "SELLER" },
  DRIVER: { title: "Drive and earn", sub: "Turn empty returns into income.", demo: { id: "+91 98765 43210", pw: "BackHaulX@2026" }, role: "DRIVER" },
};

const field =
  "w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] py-3 pl-10 pr-3 text-sm text-[#111111] placeholder:text-slate-400 focus:border-[#F5C400] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40";

function LoginForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const staff = sp.get("as") === "staff";
  const initial: PublicPortal = sp.get("as") === "driver" ? "DRIVER" : "SHIPPER";
  const next = sp.get("next");

  const [portal, setPortal] = useState<PublicPortal>(initial);
  const [id, setId] = useState("");
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const copy = COPY[portal];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!id.trim() || !pw.trim()) return setError("Enter your phone or email and password.");
    setLoading(true);
    try {
      const res = await api.login({ phone_or_email: id.trim(), password: pw }, staff ? "ADMIN" : copy.role);
      const actual = portalOf(res.user.role);
      if (!staff && actual !== portal) {
        // Wrong door: tell them where this account belongs instead of signing them into the wrong app.
        const { clearAuthSession } = await import("@/lib/api");
        clearAuthSession();
        setError(actual === "DRIVER" ? "This is a driver account. Use the driver tab." : actual === "SHIPPER" ? "This is a shipper account. Use the shipper tab." : "This is a staff account.");
        return;
      }
      const home = homeFor(res.user.role);
      router.push(next && next.startsWith(home) ? next : home);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not sign in. Try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-10rem)] max-w-md flex-col justify-center px-4 py-10">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="rounded-2xl border border-[#E2E8F0] bg-white p-7 shadow-[0_20px_50px_-30px_rgba(17,17,17,0.35)]"
      >
        {!staff && <PortalTabs value={portal} onChange={(p) => { setPortal(p); setError(null); }} />}

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={staff ? "staff" : portal}
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: 0.2 }}
            className="mt-6"
          >
            <h1 className="font-display text-3xl">{staff ? "Staff sign in" : copy.title}</h1>
            <p className="mt-1 text-sm text-slate-500">{staff ? "Operations and hub partners." : copy.sub}</p>
          </motion.div>
        </AnimatePresence>

        <AnimatePresence>
          {error && (
            <motion.p
              role="alert"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-4 overflow-hidden rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700"
            >
              {error}
            </motion.p>
          )}
        </AnimatePresence>

        <form onSubmit={submit} className="mt-5 space-y-4">
          <div className="relative">
            <label htmlFor="id" className="sr-only">Phone or email</label>
            <Phone className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
            <input id="id" className={field} value={id} onChange={(e) => setId(e.target.value)} placeholder="Phone or email" autoComplete="username" required />
          </div>
          <div className="relative">
            <label htmlFor="pw" className="sr-only">Password</label>
            <Lock className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
            <input id="pw" type={show ? "text" : "password"} className={`${field} pr-11`} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" autoComplete="current-password" required />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-1.5 top-1.5 flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <motion.button
            type="submit"
            whileTap={{ scale: 0.97 }}
            disabled={loading}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#111111] text-sm font-bold text-[#F5C400] disabled:opacity-60"
          >
            {loading ? "Signing in…" : "Sign in"} <ArrowRight className="h-4 w-4" />
          </motion.button>
        </form>

        {!staff && (
          <button
            type="button"
            onClick={() => { setId(copy.demo.id); setPw(copy.demo.pw); }}
            className="mt-3 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] text-xs font-semibold hover:bg-slate-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Fill demo {portal === "DRIVER" ? "driver" : "shipper"} login
          </button>
        )}

        <p className="mt-6 text-center text-sm text-slate-500">
          New here?{" "}
          <Link href={`/register?as=${portal.toLowerCase()}`} className="font-bold text-[#111111] underline decoration-[#F5C400] decoration-2 underline-offset-4">
            Create account
          </Link>
        </p>
      </motion.div>
      {!staff && (
        <p className="mt-4 text-center text-xs text-slate-400">
          <Link href="/login?as=staff" className="hover:text-slate-600">Staff sign in</Link>
        </p>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-sm text-slate-500">Loading…</div>}>
      <LoginForm />
    </Suspense>
  );
}

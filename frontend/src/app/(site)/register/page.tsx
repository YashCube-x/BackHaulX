"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useState } from "react";
import { ArrowRight, Lock, Mail, Phone, User } from "lucide-react";
import { api, ApiError, type UserRole } from "@/lib/api";
import { homeFor } from "@/lib/roles";
import { PortalTabs, type PublicPortal } from "@/components/auth/PortalTabs";
import { motion } from "motion/react";

function RegisterForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const [portal, setPortal] = useState<PublicPortal>(sp.get("as") === "driver" ? "DRIVER" : "SHIPPER");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const role: UserRole = portal === "DRIVER" ? "DRIVER" : "SELLER";
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !phone.trim() || !email.trim() || password.length < 6) {
      setError("Please fill all fields (password must be at least 6 characters).");
      return;
    }

    setLoading(true);
    try {
      await api.register({
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        password,
        role,
      });
      router.push(homeFor(role));
    } catch (err) {
      if (err instanceof ApiError) {
        setError(`${err.error_code}: ${err.message}`);
      } else {
        setError("Registration failed. Please check your details.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white">
    <div className="mx-auto flex min-h-[calc(100vh-7.5rem)] max-w-lg flex-col justify-center px-4 py-12">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="rounded-[10px] border border-[#111111]/10 bg-white p-8 shadow-[0_1px_2px_rgba(17,17,17,0.05),0_18px_40px_-24px_rgba(17,17,17,0.28)]"
      >
        <PortalTabs value={portal} onChange={setPortal} />
        <div className="mb-6 mt-6">
          <h1 className="font-display text-3xl">
            {portal === "DRIVER" ? "Join as a driver" : "Create your account"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {portal === "DRIVER" ? "Verify once, then take loads on your way back." : "Book your first load in two minutes."}
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-[8px] border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="name"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600"
            >
              Business or Full Name
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Agra Leather Exports Pvt Ltd"
                className="w-full rounded-[8px] border border-[#E2E8F0] bg-white py-2.5 pl-9 pr-3 text-sm text-[#111111] placeholder:text-slate-400 focus:border-[#F5C400] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="phone"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600"
              >
                Phone Number
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 9876543210"
                  className="w-full rounded-[8px] border border-[#E2E8F0] bg-white py-2.5 pl-9 pr-3 text-sm text-[#111111] placeholder:text-slate-400 focus:border-[#F5C400] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600"
              >
                Work Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="dispatch@company.in"
                  className="w-full rounded-[8px] border border-[#E2E8F0] bg-white py-2.5 pl-9 pr-3 text-sm text-[#111111] placeholder:text-slate-400 focus:border-[#F5C400] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40"
                />
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded-[8px] border border-[#E2E8F0] bg-white py-2.5 pl-9 pr-3 text-sm text-[#111111] placeholder:text-slate-400 focus:border-[#F5C400] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-[8px] bg-[#F5C400] px-4 py-3 text-sm font-bold text-[#111111] shadow-xs transition-colors hover:bg-[#E6B800] disabled:opacity-60"
          >
            {loading ? "Creating account..." : "Create Account"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-500">
          Already registered?{" "}
          <Link
            href={`/login?as=${portal.toLowerCase()}`}
            className="font-bold text-[#111111] underline decoration-[#F5C400] decoration-2 underline-offset-4 hover:text-amber-700"
          >
            Sign in
          </Link>
        </p>
      </motion.div>
    </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-sm text-slate-500">Loading…</div>}>
      <RegisterForm />
    </Suspense>
  );
}

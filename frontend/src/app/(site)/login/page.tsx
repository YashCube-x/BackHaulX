"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { ArrowRight, Lock, Phone, Sparkles } from "lucide-react";
import { api, ApiError } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [phoneOrEmail, setPhoneOrEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!phoneOrEmail.trim() || !password.trim()) {
      setError("Please enter your phone/email and password.");
      return;
    }

    setLoading(true);
    try {
      await api.login({
        phone_or_email: phoneOrEmail.trim(),
        password,
      });
      router.push("/shipper");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(`${err.error_code}: ${err.message}`);
      } else {
        setError("Unable to sign in. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = () => {
    setPhoneOrEmail("dispatch@agrafootwear.in");
    setPassword("BackHaulX@2026");
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-10rem)] max-w-md flex-col justify-center px-4 py-12">
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-8 shadow-sm">
        <div className="mb-6">
          <span className="inline-flex items-center rounded-full bg-[#FFF6CC] px-3 py-1 text-xs font-bold text-[#111111] ring-1 ring-[#F5C400]/60">
            MSME &amp; Shipper Auth
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-[#111111]">
            Sign in to BackHaulX
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage LTL corridor consignments, rates, and live OTPs.
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="phone_or_email"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600"
            >
              Phone or Email
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="phone_or_email"
                type="text"
                required
                value={phoneOrEmail}
                onChange={(e) => setPhoneOrEmail(e.target.value)}
                placeholder="+91 9876543210 or dispatch@company.in"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] py-2.5 pl-9 pr-3 text-sm text-[#111111] placeholder:text-slate-400 focus:border-[#F5C400] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40"
              />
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
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] py-2.5 pl-9 pr-3 text-sm text-[#111111] placeholder:text-slate-400 focus:border-[#F5C400] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#F5C400] px-4 py-3 text-sm font-bold text-[#111111] shadow-xs transition-colors hover:bg-[#E6B800] disabled:opacity-60"
          >
            {loading ? "Signing in..." : "Sign In"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <button
          type="button"
          onClick={fillDemo}
          className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2 text-xs font-semibold text-[#111111] hover:bg-slate-100"
        >
          <Sparkles className="h-3.5 w-3.5 text-amber-500" />
          Fill Demo MSME Credentials
        </button>

        <p className="mt-6 text-center text-sm text-slate-500">
          New to BackHaulX?{" "}
          <Link
            href="/register"
            className="font-bold text-[#111111] underline decoration-[#F5C400] decoration-2 underline-offset-4 hover:text-amber-700"
          >
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}

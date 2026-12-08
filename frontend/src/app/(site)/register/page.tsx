"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { ArrowRight, Building2, Lock, Mail, Phone, User } from "lucide-react";
import { api, ApiError, UserRole } from "@/lib/api";

const ROLE_OPTIONS: Array<{ value: UserRole; label: string; hint: string }> = [
  {
    value: "SELLER",
    label: "MSME Seller / Factory",
    hint: "Post 500 kg – 2.5 ton LTL corridor consignments",
  },
  {
    value: "CUSTOMER",
    label: "End Customer / Receiver",
    hint: "Book quick parcels and track live deliveries",
  },
  {
    value: "DRIVER",
    label: "Return-Trip Truck Driver",
    hint: "Monetize empty highway return trips",
  },
  {
    value: "HUB_STAFF",
    label: "Highway Micro-Hub Partner",
    hint: "Scan-in/out parcels at highway nodes",
  },
];

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("SELLER");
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
      router.push("/shipper");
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
    <div className="mx-auto flex min-h-[calc(100vh-10rem)] max-w-lg flex-col justify-center px-4 py-12">
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-8 shadow-sm">
        <div className="mb-6">
          <span className="inline-flex items-center rounded-full bg-[#FFF6CC] px-3 py-1 text-xs font-bold text-[#111111] ring-1 ring-[#F5C400]/60">
            Join the Corridor Network
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-[#111111]">
            Create your BackHaulX account
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Start shipping on pooled highway return trucks in under 2 minutes.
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
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] py-2.5 pl-9 pr-3 text-sm text-[#111111] placeholder:text-slate-400 focus:border-[#F5C400] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40"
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
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] py-2.5 pl-9 pr-3 text-sm text-[#111111] placeholder:text-slate-400 focus:border-[#F5C400] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40"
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
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] py-2.5 pl-9 pr-3 text-sm text-[#111111] placeholder:text-slate-400 focus:border-[#F5C400] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40"
                />
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="role"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600"
            >
              Account Role
            </label>
            <div className="relative">
              <Building2 className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <select
                id="role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] py-2.5 pl-9 pr-3 text-sm text-[#111111] focus:border-[#F5C400] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40"
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {ROLE_OPTIONS.find((r) => r.value === role)?.hint}
            </p>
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
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] py-2.5 pl-9 pr-3 text-sm text-[#111111] placeholder:text-slate-400 focus:border-[#F5C400] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#F5C400] px-4 py-3 text-sm font-bold text-[#111111] shadow-xs transition-colors hover:bg-[#E6B800] disabled:opacity-60"
          >
            {loading ? "Creating account..." : "Create Account"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-500">
          Already registered?{" "}
          <Link
            href="/login"
            className="font-bold text-[#111111] underline decoration-[#F5C400] decoration-2 underline-offset-4 hover:text-amber-700"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

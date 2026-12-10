"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Truck } from "lucide-react";
import { CallbackForm } from "@/components/landing/CallbackForm";
import { BoxesArt } from "@/components/landing/Art";

const QUICK = [
  { label: "Home", href: "/" },
  { label: "How it works", href: "/#how-h" },
  { label: "Services", href: "/#services" },
  { label: "Get a quote", href: "/#quote" },
];
const COMPANY = [
  { label: "Track a shipment", href: "/#track" },
  { label: "Sign in", href: "/login" },
  { label: "Create account", href: "/register" },
  { label: "Drive with us", href: "/register?as=driver" },
];

/** Dark footer. The call-back block only shows on the landing page; other pages get a slim bar. */
export function SiteFooter() {
  const path = usePathname();
  const landing = path === "/";
  const authPage = path === "/login" || path === "/register";

  if (authPage) {
    return (
      <footer className="relative bg-[#111111] text-[#FAFAF7]">
        <div aria-hidden className="h-[2px] w-full bg-gradient-to-r from-transparent via-[#F5C400] to-transparent" />
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 text-[11px] sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2 font-extrabold tracking-tight">
            <span className="flex h-6 w-6 items-center justify-center rounded-[6px] bg-[#F5C400] text-[#111111]">
              <Truck className="h-3.5 w-3.5 stroke-[2.5]" />
            </span>
            <span className="text-sm">
              BackHaul<span className="ml-0.5 rounded bg-[#F5C400] px-1 text-[11px] font-black text-[#111111]">X</span>
            </span>
          </Link>
          <p className="hidden items-center gap-2 text-white/55 md:flex">
            <span className="h-1 w-1 rounded-full bg-[#F5C400]" />
            Geofenced OTP
            <span className="h-1 w-1 rounded-full bg-[#F5C400]" />
            e-PoD
            <span className="h-1 w-1 rounded-full bg-[#F5C400]" />
            15 km corridor
          </p>
          <p className="flex items-center gap-3 text-white/50">
            <span>Privacy</span>
            <span>Terms</span>
            <span>© {new Date().getFullYear()} BackHaulX</span>
          </p>
        </div>
      </footer>
    );
  }

  return (
    <footer className="bg-[#111111] text-[#FAFAF7]">
      {landing && (
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-10 pt-16 sm:px-6 lg:grid-cols-2 lg:px-8">
          <BoxesArt className="mx-auto w-full max-w-md" />
          <CallbackForm />
        </div>
      )}
      <div className={`${landing ? "border-t border-white/10" : ""}`}>
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.2fr_1fr_1fr] lg:px-8">
          <div>
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F5C400] text-[#111111]">
                <Truck className="h-5 w-5 stroke-[2.25]" />
              </span>
              <span className="text-lg font-extrabold tracking-tight">
                BackHaul<span className="ml-0.5 rounded bg-[#F5C400] px-1 py-0.5 text-sm font-black text-[#111111]">X</span>
              </span>
            </Link>
            <p className="mt-3 max-w-xs text-sm text-white/60">Agra – Kanpur NH-19 corridor · 15 km band · Geofenced OTP · e-PoD</p>
          </div>
          <nav aria-label="Quick links">
            <p className="text-xs font-bold uppercase tracking-widest text-[#F5C400]">Quick links</p>
            <ul className="mt-3 space-y-2 text-sm text-white/75">
              {QUICK.map((l) => (
                <li key={l.label}><Link href={l.href} className="hover:text-[#F5C400]">{l.label}</Link></li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Company">
            <p className="text-xs font-bold uppercase tracking-widest text-[#F5C400]">Company</p>
            <ul className="mt-3 space-y-2 text-sm text-white/75">
              {COMPANY.map((l) => (
                <li key={l.label}><Link href={l.href} className="hover:text-[#F5C400]">{l.label}</Link></li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-white/50 sm:px-6 lg:px-8">
            <span>© {new Date().getFullYear()} BackHaulX. All rights reserved.</span>
            <span className="flex gap-4">
              <span>Privacy Policy</span>
              <span>Terms &amp; Conditions</span>
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}

"use client";

import { FormEvent, useState } from "react";
import { Check } from "lucide-react";

/**
 * "Request a call back" card.
 * UI only: API_CONTRACTS.md has no callback/lead endpoint yet, so nothing is sent anywhere.
 * It validates and confirms locally so the page is not misleading; wire it when an endpoint exists.
 */
export function CallbackForm() {
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const phone = String(f.get("phone") ?? "").replace(/\D/g, "");
    if (!String(f.get("name") ?? "").trim()) return setErr("Enter your name.");
    if (phone.length < 10) return setErr("Enter a 10-digit mobile number.");
    setErr(null);
    setDone(true);
  };

  const field =
    "h-12 w-full rounded-xl border border-[#111111]/15 bg-[#FAFAF7] px-4 text-sm font-medium text-[#111111] outline-none transition placeholder:text-neutral-500 focus:border-[#111111] focus:ring-2 focus:ring-[#F5C400]";

  return (
    <div className="rounded-2xl bg-white p-5 text-[#111111] shadow-[0_24px_60px_-30px_rgba(0,0,0,0.6)] sm:p-6">
      <h3 className="font-display text-lg font-bold">Request a call back</h3>
      {done ? (
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-[#FFF6CC] p-4 text-sm font-semibold" role="status">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F5C400]">
            <Check className="h-4 w-4" />
          </span>
          Thanks. We will call you soon.
        </div>
      ) : (
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2" noValidate>
          <label className="sr-only" htmlFor="cb-name">First name</label>
          <input id="cb-name" name="name" placeholder="First name" autoComplete="given-name" className={field} />
          <label className="sr-only" htmlFor="cb-biz">Business</label>
          <input id="cb-biz" name="business" placeholder="Business name" autoComplete="organization" className={field} />
          <label className="sr-only" htmlFor="cb-phone">Contact number</label>
          <input id="cb-phone" name="phone" type="tel" inputMode="numeric" placeholder="Contact number" autoComplete="tel" className={field} />
          <button
            type="submit"
            className="h-12 rounded-xl bg-[#F5C400] text-sm font-bold text-[#111111] transition active:scale-95 hover:bg-[#E6B800]"
          >
            Submit
          </button>
          {err && (
            <p className="text-xs font-semibold text-[#dc2626] sm:col-span-2" role="alert">
              {err}
            </p>
          )}
        </form>
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Download, LogOut } from "lucide-react";
import { getStoredUser, isMockMode, setMockMode, clearAuthSession } from "@/lib/api";
import { useDriver } from "@/components/driver/DriverContext";

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
}

export default function ProfilePage() {
  const { truck, online, setOnline } = useDriver();
  const [name, setName] = useState("Rajesh Kumar");
  const [demo, setDemo] = useState(true);
  const [installEvt, setInstallEvt] = useState<InstallEvent | null>(null);

  useEffect(() => {
    const u = getStoredUser();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read browser-only storage after hydration
    if (u?.name) setName(u.name);
    setDemo(isMockMode());
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  return (
    <div className="space-y-5">
      <h1 className="font-display text-2xl font-extrabold">Profile</h1>

      <section className="rounded-xl border border-[#111111]/12 bg-white p-4">
        <p className="font-display text-lg font-bold">{name}</p>
        <dl className="num mt-3 space-y-2 text-sm">
          <Row label="Vehicle" value={truck.reg} />
          <Row label="Model" value={truck.model} />
          <Row label="KYC" value="VERIFIED" />
        </dl>
        <Link href="/driver/kyc" className="mt-3 flex min-h-11 items-center text-sm font-bold underline underline-offset-4">
          Update licence / RC documents
        </Link>
      </section>

      <section className="divide-y divide-[#111111]/8 rounded-xl border border-[#111111]/12 bg-white">
        <Toggle label="Online for new loads" checked={online} onChange={setOnline} />
        <Toggle
          label="Demo mode (no server)"
          checked={demo}
          onChange={(v) => {
            setMockMode(v);
            setDemo(v);
          }}
        />
      </section>

      {installEvt && (
        <button
          type="button"
          onClick={() => void installEvt.prompt()}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#111111] text-sm font-bold text-[#F5C400]"
        >
          <Download className="h-4 w-4" /> Install BackHaulX on this phone
        </button>
      )}

      <Link
        href="/login"
        onClick={() => clearAuthSession()}
        className="flex h-12 items-center justify-center gap-2 rounded-lg border border-[#111111] text-sm font-bold"
      >
        <LogOut className="h-4 w-4" /> Log out
      </Link>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="font-sans text-neutral-600">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-14 w-full items-center justify-between px-4 text-sm font-semibold"
    >
      {label}
      <span className={`flex h-8 w-14 items-center rounded-full p-1 ${checked ? "bg-[#111111]" : "bg-[#111111]/25"}`}>
        <span className={`h-6 w-6 rounded-full bg-[#F5C400] transition-transform ${checked ? "translate-x-6" : ""}`} />
      </span>
    </button>
  );
}

"use client";

import Link from "next/link";
import { Rise, Stack, Switch } from "@/components/driver/ui";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmLogout } from "@/components/ConfirmLogout";
import { Download, LogOut } from "lucide-react";
import { api } from "@/lib/api";
import { useSessionUser } from "@/lib/useSessionUser";
import { useDriver } from "@/components/driver/DriverContext";

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
}

export default function ProfilePage() {
  const { truck, online, setOnline } = useDriver();
  const user = useSessionUser();
  const name = user?.name ?? "Driver";
  const kyc = user?.kyc_status ?? "PENDING";
  const router = useRouter();
  const [confirmOut, setConfirmOut] = useState(false);
  const [installEvt, setInstallEvt] = useState<InstallEvent | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  return (
    <Stack className="space-y-5">
      <Rise><h1 className="font-display text-2xl font-extrabold">Profile</h1></Rise>

      <Rise><section className="rounded-xl border border-[#111111]/12 bg-white p-4">
        <p className="font-display text-lg font-bold">{name}</p>
        <dl className="num mt-3 space-y-2 text-sm">
          <Row label="Vehicle" value={truck.reg} />
          <Row label="Model" value={truck.model} />
          <Row label="KYC" value={kyc} />
        </dl>
        <Link href="/driver/kyc" className="mt-3 flex min-h-11 items-center text-sm font-bold underline underline-offset-4">
          Update licence / RC
        </Link>
      </section></Rise>

      <Rise><section className="divide-y divide-[#111111]/8 rounded-xl border border-[#111111]/12 bg-white">
        <Toggle label="Online for new loads" checked={online} onChange={setOnline} />
      </section></Rise>

      {installEvt && (
        <button
          type="button"
          onClick={() => void installEvt.prompt()}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#111111] text-sm font-bold text-[#F5C400]"
        >
          <Download className="h-4 w-4" /> Install BackHaulX on this phone
        </button>
      )}

      <button
        type="button"
        onClick={() => setConfirmOut(true)}
        className="flex h-12 items-center justify-center gap-2 rounded-lg border border-[#111111] text-sm font-bold"
      >
        <LogOut className="h-4 w-4" /> Log out
      </button>
      <ConfirmLogout
        open={confirmOut}
        onCancel={() => setConfirmOut(false)}
        onConfirm={() => {
          setConfirmOut(false);
          void api.logout();
          router.push("/login");
        }}
      />
    </Stack>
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
    <div className="flex min-h-14 w-full items-center justify-between px-4 text-sm font-semibold">
      {label}
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

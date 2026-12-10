"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, FileUp, Loader2 } from "lucide-react";
import { MotionButton, Pop, Rise, Stack, press } from "@/components/driver/ui";
import { KycStatus, api } from "@/lib/api";
import { NumInput } from "@/components/NumInput";

const field =
  "h-12 w-full rounded-lg border border-[#111111] bg-white px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#F5C400] focus:ring-offset-2";

export default function KycPage() {
  const [license, setLicense] = useState("");
  const [reg, setReg] = useState("");
  const [capacity, setCapacity] = useState(18000);
  const [cbm, setCbm] = useState(36);
  const [doc, setDoc] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<KycStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const valid = license.trim().length >= 8 && reg.trim().length >= 6 && capacity >= 500 && cbm > 0 && doc;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || !doc) return;
    setBusy(true);
    setError(null);
    try {
      // Upload first (A2), then send the returned url as `doc_url`.
      const { url } = await api.uploadFile(doc, "KYC_DOC");
      const res = await api.submitDriverKyc({
        license_no: license.trim().toUpperCase(),
        vehicle_reg: reg.trim().toUpperCase(),
        capacity_kg: capacity,
        capacity_cbm: cbm,
        doc_url: url,
      });
      setStatus(res.kyc_status);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit KYC.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack className="space-y-5">
      <Rise><Link href="/driver/profile" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold">
        <ArrowLeft className="h-4 w-4" /> Profile
      </Link></Rise>
      <Rise><h1 className="font-display text-2xl">Driver KYC</h1>
      <p className="mt-1 text-sm text-neutral-600">Licence and RC, checked within hours.</p></Rise>

      {status ? (
        <Pop key="ok" className="rounded-xl border border-[#16A34A]/40 bg-[#16A34A]/8 p-4">
          <p className="font-display text-lg text-[#15803D]">Submitted</p>
          <p className="num mt-1 text-sm">Status: <strong>{status}</strong>. An admin will review it.</p>
        </Pop>
      ) : (
        <Rise><form onSubmit={submit} className="space-y-4">
          <label className="block text-xs font-bold">
            Driving licence number
            <input className={`${field} num mt-1 uppercase`} value={license} onChange={(e) => setLicense(e.target.value)} placeholder="UP8020150012345" autoCapitalize="characters" required />
          </label>
          <label className="block text-xs font-bold">
            Vehicle registration
            <input className={`${field} num mt-1 uppercase`} value={reg} onChange={(e) => setReg(e.target.value)} placeholder="UP-80-BT-4921" autoCapitalize="characters" required />
          </label>
          <label className="block text-xs font-bold">
            Truck capacity (kg)
            <NumInput className={`${field} num mt-1`} type="number" inputMode="numeric" min={500} step={100} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} required />
          </label>
          <label className="block text-xs font-bold">
            Truck cargo volume (m³)
            <NumInput className={`${field} num mt-1`} type="number" inputMode="decimal" min={1} max={200} step={0.5} value={cbm} onChange={(e) => setCbm(Number(e.target.value))} required />
            <span className="mt-1 block text-[11px] font-medium text-neutral-500">Length × width × height of the cargo box. A 18 t truck is usually about 36 m³.</span>
          </label>
          <div>
            <p className="text-xs font-bold">Licence and RC (photo or PDF)</p>
            <label className="mt-1 flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-[#111111]/40 px-4 py-3 text-sm font-semibold hover:border-[#111111]">
              <FileUp className="h-5 w-5" />
              <span className="truncate">{doc ? doc.name : "Choose or take a photo"}</span>
              <input type="file" accept="image/*,application/pdf" capture="environment" className="sr-only" onChange={(e) => setDoc(e.target.files?.[0] ?? null)} />
            </label>
          </div>
          {error && <p role="alert" className="rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/8 px-3 py-2 text-sm text-[#991B1B]">{error}</p>}
          <MotionButton type="submit" {...press} disabled={!valid || busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#111111] text-sm font-bold text-[#F5C400] disabled:opacity-40">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Submit for verification
          </MotionButton>
        </form></Rise>
      )}
    </Stack>
  );
}

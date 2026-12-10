"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import {
  ArrowRight,
  Calculator,
  MapPin,
  TrendingDown,
  Weight,
} from "lucide-react";
import { api, ApiError, QuoteResponse } from "@/lib/api";
import { CITY_HUBS, CORRIDOR_PRESETS } from "@/lib/corridors";
import { NumInput } from "@/components/NumInput";

export function QuoteCalculator() {
  const [originIdx, setOriginIdx] = useState(0); // Agra
  const [destIdx, setDestIdx] = useState(3); // Kanpur
  const [customCoords, setCustomCoords] = useState(false);

  const [originLat, setOriginLat] = useState(CITY_HUBS[0].lat);
  const [originLon, setOriginLon] = useState(CITY_HUBS[0].lon);
  const [destLat, setDestLat] = useState(CITY_HUBS[3].lat);
  const [destLon, setDestLon] = useState(CITY_HUBS[3].lon);
  const [weightKg, setWeightKg] = useState(1200);

  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runQuote = async (
    oLat: number,
    oLon: number,
    dLat: number,
    dLon: number,
    wKg: number
  ) => {
    setError(null);
    if (wKg <= 0) {
      setError("Weight must be greater than 0 kg.");
      return;
    }
    setLoading(true);
    try {
      const res = await api.getQuote({
        origin_lat: oLat,
        origin_lon: oLon,
        dest_lat: dLat,
        dest_lon: dLon,
        weight_kg: wKg,
      });
      setQuote(res);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(`${err.error_code}: ${err.message}`);
      } else {
        setError("Could not calculate quote. Please check coordinates.");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial quote on mount
    void runQuote(originLat, originLon, destLat, destLon, weightKg);
    // Run initial quote on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleOriginChange = (idx: number) => {
    setOriginIdx(idx);
    const hub = CITY_HUBS[idx];
    setOriginLat(hub.lat);
    setOriginLon(hub.lon);
    void runQuote(hub.lat, hub.lon, destLat, destLon, weightKg);
  };

  const handleDestChange = (idx: number) => {
    setDestIdx(idx);
    const hub = CITY_HUBS[idx];
    setDestLat(hub.lat);
    setDestLon(hub.lon);
    void runQuote(originLat, originLon, hub.lat, hub.lon, weightKg);
  };

  const handlePresetClick = (presetId: string) => {
    const preset = CORRIDOR_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const oIdx = CITY_HUBS.findIndex((h) => h.name === preset.origin.name);
    const dIdx = CITY_HUBS.findIndex((h) => h.name === preset.destination.name);
    if (oIdx >= 0) setOriginIdx(oIdx);
    if (dIdx >= 0) setDestIdx(dIdx);
    setOriginLat(preset.origin.lat);
    setOriginLon(preset.origin.lon);
    setDestLat(preset.destination.lat);
    setDestLon(preset.destination.lon);
    setCustomCoords(false);
    void runQuote(
      preset.origin.lat,
      preset.origin.lon,
      preset.destination.lat,
      preset.destination.lon,
      weightKg
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runQuote(originLat, originLon, destLat, destLon, weightKg);
  };

  const savingsInr = quote
    ? Math.max(0, quote.market_rate_inr - quote.pooled_rate_inr)
    : 0;

  return (
    <div className="rounded-3xl border border-[#E2E8F0] bg-white p-6 shadow-xl shadow-slate-200/70 sm:p-7">
      <div className="mb-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F5C400] text-[#111111] shadow-xs">
            <Calculator className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-[#111111]">
              Instant Pooled-Rate Calculator
            </h2>
            <p className="text-xs text-slate-500">
              Market FTL vs BackHaulX Marginal Detour Rate
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCustomCoords(!customCoords)}
          className="rounded-full border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-1 text-xs font-semibold text-[#111111] hover:bg-slate-100"
        >
          {customCoords ? "Use City Presets" : "Custom Lat/Lon"}
        </button>
      </div>

      {/* Quick Corridor Pills */}
      <div className="mb-4 flex flex-wrap gap-1.5">
        {CORRIDOR_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => handlePresetClick(preset.id)}
            className="rounded-full border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-1 text-xs font-semibold text-[#111111] transition-colors hover:border-[#F5C400] hover:bg-[#FFF6CC]"
          >
            {preset.name} ({preset.highway})
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {!customCoords ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Pickup Hub
              </label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <select
                  value={originIdx}
                  onChange={(e) => handleOriginChange(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] py-2 pl-9 pr-3 text-sm font-medium text-[#111111] focus:border-[#F5C400] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40"
                >
                  {CITY_HUBS.map((hub, idx) => (
                    <option key={hub.name} value={idx}>
                      {hub.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Dropoff Hub
              </label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-amber-500" />
                <select
                  value={destIdx}
                  onChange={(e) => handleDestChange(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] py-2 pl-9 pr-3 text-sm font-medium text-[#111111] focus:border-[#F5C400] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F5C400]/40"
                >
                  {CITY_HUBS.map((hub, idx) => (
                    <option key={hub.name} value={idx}>
                      {hub.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Origin Lat / Lon
              </label>
              <div className="flex gap-1.5">
                <NumInput
                  type="number"
                  step="0.0001"
                  value={originLat}
                  onChange={(e) => setOriginLat(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-2.5 py-1.5 font-mono text-xs"
                />
                <NumInput
                  type="number"
                  step="0.0001"
                  value={originLon}
                  onChange={(e) => setOriginLon(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Dest Lat / Lon
              </label>
              <div className="flex gap-1.5">
                <NumInput
                  type="number"
                  step="0.0001"
                  value={destLat}
                  onChange={(e) => setDestLat(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-2.5 py-1.5 font-mono text-xs"
                />
                <NumInput
                  type="number"
                  step="0.0001"
                  value={destLon}
                  onChange={(e) => setDestLon(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
            </div>
          </div>
        )}

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="calc-weight"
              className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500"
            >
              <Weight className="h-3.5 w-3.5" />
              Consignment Weight (kg)
            </label>
            <span className="rounded-full bg-[#FFF6CC] px-2.5 py-0.5 font-mono text-xs font-bold text-[#111111] tabular-nums">
              {weightKg.toLocaleString("en-IN")} kg
            </span>
          </div>
          <div className="flex items-center gap-3">
            <input
              id="calc-weight"
              type="range"
              min={100}
              max={5000}
              step={50}
              value={weightKg}
              onChange={(e) => setWeightKg(Number(e.target.value))}
              className="h-2 flex-1 cursor-pointer appearance-none rounded-lg bg-slate-200 accent-[#F5C400]"
            />
            <NumInput
              type="number"
              min={1}
              max={15000}
              value={weightKg}
              onChange={(e) => setWeightKg(Number(e.target.value))}
              className="w-24 rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-2.5 py-1.5 text-right font-mono text-sm font-bold text-[#111111] tabular-nums focus:border-[#F5C400] focus:outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-full bg-[#111111] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
        >
          {loading ? "Calculating Corridor Rate..." : "Recalculate Pooled Quote"}
        </button>
      </form>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {quote && (
        <div className="mt-5 rounded-2xl border border-[#E2E8F0] bg-[#FAFAF7] p-4">
          <div className="grid grid-cols-1 gap-3.5 min-[420px]:grid-cols-2">
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                Market Rate (FTL)
              </div>
              <div className="mt-1 break-words font-mono text-xl font-bold text-slate-400 line-through tabular-nums">
                ₹{quote.market_rate_inr.toLocaleString("en-IN")}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                Dedicated round-trip
              </div>
            </div>

            <div className="rounded-xl border-2 border-[#10B981] bg-white p-3.5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wide text-[#10B981]">
                  BackHaulX Pooled
                </span>
                <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-800">
                  <TrendingDown className="h-3 w-3" />
                  -{quote.savings_pct}%
                </span>
              </div>
              <div className="mt-1 break-words font-mono text-2xl font-black text-[#111111] tabular-nums">
                ₹{quote.pooled_rate_inr.toLocaleString("en-IN")}
              </div>
              <div className="mt-0.5 text-[11px] font-semibold text-emerald-700">
                Save ₹{savingsInr.toLocaleString("en-IN")}
              </div>
            </div>
          </div>

          <Link
            href={`/shipper?origin=${originIdx}&dest=${destIdx}&weight=${weightKg}`}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#F5C400] px-4 py-3 text-sm font-extrabold text-[#111111] shadow-xs transition-colors hover:bg-[#E6B800]"
          >
            Book this load
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}
    </div>
  );
}

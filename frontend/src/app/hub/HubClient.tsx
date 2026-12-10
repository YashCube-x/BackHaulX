"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Camera,
  CheckCircle2,
  History,
  LocateFixed,
  LogOut,
  MapPin,
  Package,
  QrCode,
  RefreshCw,
  Truck,
  X,
} from "lucide-react";
import { ConfirmLogout } from "@/components/ConfirmLogout";
import { ApiError, api, getStoredUser, type AuthUser } from "@/lib/api";
import {
  createHubScan,
  extractTrackingInput,
  listHubScans,
  resolveConsignmentId,
  type HubScanCreateResponse,
  type HubScanItem,
  type HubScanType,
} from "./hubApi";

const PRESET_HUBS = [
  "NH-19 Sikandra Micro-Hub, Agra",
  "Firozabad Highway Dhaba Hub, NH-19",
  "Etawah Bypass Transfer Point, NH-19",
  "Kanpur Fazalganj Feeder Hub",
];

interface BarcodeDetectorResult {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect(source: HTMLVideoElement): Promise<BarcodeDetectorResult[]>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorInstance;
  }
}

function formatScanTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function HubClient() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);

  const [codeInput, setCodeInput] = useState("");
  const [hubName, setHubName] = useState(PRESET_HUBS[0]);
  const [notes, setNotes] = useState("");
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState<HubScanType | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [activeConsignmentId, setActiveConsignmentId] = useState<number | null>(null);
  const [scans, setScans] = useState<HubScanItem[]>([]);
  const [lastResult, setLastResult] = useState<HubScanCreateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerMsg, setScannerMsg] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const scanLockRef = useRef(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read browser-only storage after hydration
    setUser(getStoredUser());
  }, []);

  const stopCamera = useCallback(() => {
    if (rafRef.current != null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setScannerOpen(false);
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current != null) window.cancelAnimationFrame(rafRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const loadHistoryForId = useCallback(async (consignmentId: number) => {
    setLoadingHistory(true);
    try {
      const items = await listHubScans(consignmentId);
      setActiveConsignmentId(consignmentId);
      setScans(items);
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Could not load scan history."
      );
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  const handleLoadHistory = async () => {
    setError(null);
    setLastResult(null);
    try {
      const id = await resolveConsignmentId(codeInput);
      await loadHistoryForId(id);
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Could not resolve consignment."
      );
    }
  };

  const handleStartScanner = async () => {
    setError(null);
    setScannerMsg(null);
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setScannerMsg("Camera scanning is unavailable in this browser. Enter the code manually below.");
      return;
    }
    if (!window.BarcodeDetector) {
      setScannerMsg(
        "Live QR/barcode detection is not supported in this browser. Use manual consignment ID / BHX- code entry."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
      });
      streamRef.current = stream;
      setScannerOpen(true);

      const detector = new window.BarcodeDetector({
        formats: ["qr_code", "code_128", "code_39", "ean_13"],
      });

      const attachAndScan = async () => {
        const video = videoRef.current;
        if (!video || !streamRef.current) return;
        if (video.srcObject !== stream) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
        if (video.readyState >= 2) {
          try {
            const found = await detector.detect(video);
            const value = found.find((item) => item.rawValue)?.rawValue;
            if (value) {
              const extracted = extractTrackingInput(value);
              setCodeInput(extracted);
              stopCamera();
              setScannerMsg(`Scanned code: ${extracted}`);
              return;
            }
          } catch {
            // Continue polling frames while camera is active
          }
        }
        rafRef.current = window.requestAnimationFrame(() => {
          void attachAndScan();
        });
      };

      rafRef.current = window.requestAnimationFrame(() => {
        void attachAndScan();
      });
    } catch {
      stopCamera();
      setScannerMsg("Camera permission denied or no camera detected. Enter the code manually below.");
    }
  };

  const handleCaptureGps = () => {
    setGpsStatus(null);
    if (!navigator.geolocation) {
      setGpsStatus("Geolocation is unavailable on this device.");
      return;
    }
    setGpsStatus("Getting GPS fix...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lon: Number(pos.coords.longitude.toFixed(5)),
        });
        setGpsStatus("GPS attached.");
      },
      () => {
        setGpsStatus("Could not read GPS location. Scan still works without coordinates.");
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleScan = async (scanType: HubScanType) => {
    if (scanLockRef.current || submitting !== null) return;
    setError(null);
    setLastResult(null);

    const cleanHub = hubName.trim();
    if (cleanHub.length < 2) {
      setError("Enter a valid Micro-Hub name (at least 2 characters).");
      return;
    }

    scanLockRef.current = true;
    setSubmitting(scanType);
    try {
      const consignmentId = await resolveConsignmentId(codeInput);
      const res = await createHubScan({
        consignment_id: consignmentId,
        hub_name: cleanHub,
        scan_type: scanType,
        lat: coords?.lat ?? null,
        lon: coords?.lon ?? null,
        notes: notes.trim() ? notes.trim() : null,
      });
      setLastResult(res);
      setNotes("");
      await loadHistoryForId(consignmentId);
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to record hub scan. Please try again."
      );
    } finally {
      scanLockRef.current = false;
      setSubmitting(null);
    }
  };

  const handleLogout = () => {
    setConfirmLogout(false);
    void api.logout();
    router.push("/login?as=staff");
  };

  return (
    <div className="min-h-screen bg-[#FAFAF7] text-[#111111]">
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link href="/" className="flex items-center gap-2 shrink-0">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F5C400] text-[#111111] ring-1 ring-amber-400/50">
                <Truck className="h-5 w-5 stroke-[2.25]" />
              </span>
              <span className="font-display text-lg font-extrabold tracking-tight">
                BackHaul
                <span className="ml-0.5 rounded bg-[#F5C400] px-1 py-0.5 text-sm font-black">X</span>
              </span>
            </Link>
            <span className="rounded-[5px] bg-[#111111] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide text-[#F5C400]">
              HUB PWA
            </span>
          </div>

          <div className="flex items-center gap-2">
            {user && (
              <span className="hidden truncate max-w-44 rounded-full border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-1 text-xs font-semibold sm:inline">
                {user.name}
              </span>
            )}
            <button
              type="button"
              onClick={() => setConfirmLogout(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-[5px] border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#111111] hover:bg-neutral-50 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        <div>
          <h1 className="font-display text-2xl font-extrabold sm:text-3xl">Micro-Hub Parcel Scanner</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Log highway feeder drop-offs (<span className="font-semibold">SCAN_IN</span>) and truck handovers (
            <span className="font-semibold">SCAN_OUT</span>) during city no-entry hours.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[#DC2626]/30 bg-[#DC2626]/8 px-4 py-3 text-sm font-medium text-[#991B1B]"
          >
            {error}
          </div>
        )}

        {lastResult && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          >
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            <div>
              <p className="font-bold">
                Recorded {lastResult.scan_type} (#{lastResult.id}) for consignment #{lastResult.consignment_id}
              </p>
              <p className="mt-0.5 text-xs text-emerald-800">
                Hub: {lastResult.hub_name} • Consignment status:{" "}
                <span className="font-mono font-bold">{lastResult.consignment_status}</span>
              </p>
            </div>
          </div>
        )}

        <section aria-labelledby="scanner-h" className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="scanner-h" className="flex items-center gap-2 text-base font-extrabold">
              <QrCode className="h-5 w-5 text-[#F5C400]" />
              1. Identify Consignment
            </h2>
            {!scannerOpen ? (
              <button
                type="button"
                onClick={() => void handleStartScanner()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-[5px] bg-[#111111] px-3 py-2 text-xs font-bold text-[#F5C400] hover:bg-black cursor-pointer"
              >
                <Camera className="h-4 w-4" />
                Scan QR / Barcode
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-[5px] border border-[#E2E8F0] px-3 py-2 text-xs font-bold text-[#111111] cursor-pointer"
              >
                <X className="h-4 w-4" />
                Close Camera
              </button>
            )}
          </div>

          {scannerOpen && (
            <div className="overflow-hidden rounded-xl border border-[#111111]/20 bg-black">
              <video ref={videoRef} playsInline muted className="h-56 w-full object-cover" />
            </div>
          )}

          {scannerMsg && (
            <p role="status" className="rounded-lg bg-[#FFF6CC] px-3 py-2 text-xs font-semibold text-[#111111]">
              {scannerMsg}
            </p>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="hub-consignment-code" className="sr-only">
              Consignment ID or BHX tracking code
            </label>
            <input
              id="hub-consignment-code"
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="Consignment ID (e.g. 1) or BHX-XXXXXXXX"
              autoComplete="off"
              className="h-12 flex-1 rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-3.5 font-mono text-sm font-semibold outline-none focus:border-[#111111] focus:bg-white focus:ring-2 focus:ring-[#F5C400]"
            />
            <button
              type="button"
              disabled={loadingHistory || !codeInput.trim()}
              onClick={() => void handleLoadHistory()}
              className="inline-flex h-12 items-center justify-center gap-1.5 rounded-xl border border-[#111111]/20 bg-white px-4 text-sm font-bold hover:bg-neutral-50 cursor-pointer disabled:opacity-50"
            >
              <History className="h-4 w-4" />
              {loadingHistory ? "Loading…" : "Load History"}
            </button>
          </div>
        </section>

        <section aria-labelledby="hub-details-h" className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 space-y-4">
          <h2 id="hub-details-h" className="flex items-center gap-2 text-base font-extrabold">
            <MapPin className="h-5 w-5 text-[#F5C400]" />
            2. Micro-Hub &amp; Handover Details
          </h2>

          <div className="space-y-3">
            <div>
              <label htmlFor="hub-preset" className="mb-1 block text-xs font-bold uppercase tracking-wide text-neutral-600">
                Quick Highway Hub Preset
              </label>
              <select
                id="hub-preset"
                value={PRESET_HUBS.includes(hubName) ? hubName : "__custom__"}
                onChange={(e) => {
                  if (e.target.value !== "__custom__") setHubName(e.target.value);
                }}
                className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-3 text-sm font-semibold"
              >
                {PRESET_HUBS.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
                <option value="__custom__">Custom Hub Name</option>
              </select>
            </div>

            <div>
              <label htmlFor="hub-name" className="mb-1 block text-xs font-bold uppercase tracking-wide text-neutral-600">
                Micro-Hub Name
              </label>
              <input
                id="hub-name"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={hubName}
                onChange={(e) => setHubName(e.target.value)}
                placeholder="e.g. NH-19 Sikandra Micro-Hub, Agra"
                className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-3 text-sm"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <div>
                <label htmlFor="hub-notes" className="mb-1 block text-xs font-bold uppercase tracking-wide text-neutral-600">
                  Handover Notes (optional)
                </label>
                <input
                  id="hub-notes"
                  type="text"
                  maxLength={255}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Seal intact, bay #2, driver handover"
                  className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-3 text-sm"
                />
              </div>

              <button
                type="button"
                onClick={handleCaptureGps}
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] px-3.5 text-xs font-bold hover:bg-neutral-100 cursor-pointer"
              >
                <LocateFixed className="h-4 w-4" />
                {coords ? `${coords.lat.toFixed(3)}, ${coords.lon.toFixed(3)}` : "Attach GPS"}
              </button>
            </div>
            {gpsStatus && <p className="text-xs text-neutral-600">{gpsStatus}</p>}
          </div>

          <div className="grid gap-3 pt-1 sm:grid-cols-2">
            <button
              type="button"
              disabled={submitting !== null || !codeInput.trim()}
              onClick={() => void handleScan("SCAN_IN")}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#F5C400] px-4 py-3 text-sm font-extrabold text-[#111111] transition hover:bg-[#E6B800] cursor-pointer disabled:opacity-50"
            >
              <ArrowDownToLine className="h-4 w-4" />
              {submitting === "SCAN_IN" ? "Recording SCAN_IN…" : "SCAN IN (Drop at Hub)"}
            </button>
            <button
              type="button"
              disabled={submitting !== null || !codeInput.trim()}
              onClick={() => void handleScan("SCAN_OUT")}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#111111] px-4 py-3 text-sm font-extrabold text-[#F5C400] transition hover:bg-black cursor-pointer disabled:opacity-50"
            >
              <ArrowUpFromLine className="h-4 w-4" />
              {submitting === "SCAN_OUT" ? "Recording SCAN_OUT…" : "SCAN OUT (Load to Truck)"}
            </button>
          </div>
        </section>

        <section aria-labelledby="history-h" className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 id="history-h" className="flex items-center gap-2 text-base font-extrabold">
              <Package className="h-5 w-5 text-[#F5C400]" />
              Scan History {activeConsignmentId != null ? `(Consignment #${activeConsignmentId})` : ""}
            </h2>
            {activeConsignmentId != null && (
              <button
                type="button"
                disabled={loadingHistory}
                onClick={() => void loadHistoryForId(activeConsignmentId)}
                className="inline-flex items-center gap-1 rounded-[5px] border border-[#E2E8F0] px-2.5 py-1 text-xs font-bold hover:bg-neutral-50 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${loadingHistory ? "animate-spin" : ""}`} />
                Refresh
              </button>
            )}
          </div>

          {activeConsignmentId == null ? (
            <p className="mt-3 text-sm text-neutral-500">
              Enter a consignment ID or tracking code above and click <span className="font-semibold">Load History</span> or submit a scan.
            </p>
          ) : loadingHistory && scans.length === 0 ? (
            <p className="mt-3 text-sm text-neutral-500">Loading scan events…</p>
          ) : scans.length === 0 ? (
            <p className="mt-3 text-sm text-neutral-500">
              No micro-hub scans recorded yet for consignment #{activeConsignmentId}.
            </p>
          ) : (
            <ol className="mt-4 space-y-2.5">
              {scans.map((s) => (
                <li
                  key={s.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#FAFAF7] p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-[5px] px-2 py-0.5 font-mono text-[11px] font-bold ${
                          s.scan_type === "SCAN_IN"
                            ? "bg-[#FFF6CC] text-[#111111]"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {s.scan_type}
                      </span>
                      <span className="text-sm font-bold">{s.hub_name}</span>
                    </div>
                    {s.notes && <p className="mt-1 text-xs text-neutral-700">{s.notes}</p>}
                    {s.lat != null && s.lon != null && (
                      <p className="mt-0.5 font-mono text-[11px] text-neutral-500">
                        GPS: {s.lat.toFixed(4)}, {s.lon.toFixed(4)}
                      </p>
                    )}
                  </div>
                  <span className="font-mono text-xs text-neutral-500">{formatScanTime(s.created_at)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </main>

      <ConfirmLogout
        open={confirmLogout}
        onCancel={() => setConfirmLogout(false)}
        onConfirm={handleLogout}
      />
    </div>
  );
}

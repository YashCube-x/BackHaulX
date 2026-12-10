"use client";

import { FormEvent, useState } from "react";
import { UserPlus } from "lucide-react";
import { getAccessToken } from "@/lib/api";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
type Role = "HUB_STAFF" | "ADMIN" | "CUSTOMER";

export function StaffPanel() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("HUB_STAFF");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const token = getAccessToken();
      const res = await fetch(`${API_BASE}/api/v1/admin/users`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ name: name.trim(), phone: phone.trim(), email: email.trim(), password, role }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.message || `Request failed (${res.status})`);
      setNotice(`Created ${payload.role} account #${payload.id} (${payload.email}).`);
      setName("");
      setPhone("");
      setEmail("");
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create user.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="rounded-[5px] border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-[5px] border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {notice}
        </div>
      )}
      <section className="rounded-[5px] border border-[#E2E8F0] bg-white p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <UserPlus className="h-5 w-5 text-[#F5C400]" />
          Provision Staff &amp; Internal Accounts
        </h2>
        <p className="mt-1 text-xs text-neutral-500">
          Create HUB_STAFF, ADMIN, or CUSTOMER accounts (blocked from public /register).
        </p>
        <form onSubmit={create} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Full name"
          className="rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2 text-sm"
        />
        <input
          type="text"
          required
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Phone (+91 ...)"
          className="rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2 text-sm"
        />
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email"
          className="rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2 text-sm"
        />
        <input
          type="password"
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password (min 6)"
          className="rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2 text-sm"
        />
        <select
          aria-label="Account role"
          value={role}
          onChange={(e) =>
            setRole(e.target.value as Role)
          }
          className="rounded-[5px] border border-[#E2E8F0] bg-[#FAFAF7] px-3 py-2 text-sm font-semibold"
        >
          <option value="HUB_STAFF">HUB_STAFF</option>
          <option value="ADMIN">ADMIN</option>
          <option value="CUSTOMER">CUSTOMER</option>
        </select>
        <button
          type="submit"
          disabled={busy}
          className="rounded-[5px] bg-[#111111] px-4 py-2 text-sm font-bold text-[#F5C400] hover:opacity-90 cursor-pointer disabled:opacity-50"
        >
          {busy ? "Creating..." : "Create account"}
        </button>
      </form>
      </section>
    </div>
  );
}

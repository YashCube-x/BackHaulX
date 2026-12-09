import { Check, Clock, X } from "lucide-react";
import type { KycStatus } from "@/lib/api";

const STYLE: Record<KycStatus, { text: string; cls: string; Icon: typeof Check }> = {
  VERIFIED: { text: "KYC verified", cls: "border-[#16A34A]/40 bg-[#16A34A]/10 text-[#15803D]", Icon: Check },
  PENDING: { text: "KYC pending", cls: "border-[#F5C400] bg-[#FFF6CC] text-[#111111]", Icon: Clock },
  REJECTED: { text: "KYC rejected", cls: "border-[#DC2626]/40 bg-[#DC2626]/10 text-[#991B1B]", Icon: X },
};

/** Driver KYC state taken from the signed-in user, never hardcoded. */
export function KycBadge({ status }: { status: KycStatus }) {
  const { text, cls, Icon } = STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${cls}`}>
      <Icon className="h-3.5 w-3.5" strokeWidth={3} /> {text}
    </span>
  );
}

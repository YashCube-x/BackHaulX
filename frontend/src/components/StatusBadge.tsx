import { ConsignmentStatus } from "@/lib/api";

const STATUS_STYLES: Record<
  ConsignmentStatus,
  { label: string; classes: string }
> = {
  CREATED: {
    label: "Created",
    classes: "bg-slate-100 text-slate-700 border-slate-200",
  },
  CORRIDOR_MATCHED: {
    label: "Corridor Matched",
    classes: "bg-sky-50 text-sky-700 border-sky-200",
  },
  ASSIGNED: {
    label: "Driver Assigned",
    classes: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  PICKED_UP: {
    label: "Picked Up",
    classes: "bg-amber-50 text-amber-800 border-amber-200",
  },
  IN_TRANSIT: {
    label: "In Transit",
    classes: "bg-orange-50 text-orange-700 border-orange-200",
  },
  DELIVERED: {
    label: "Delivered",
    classes: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  SETTLED: {
    label: "Settled",
    classes: "bg-emerald-100 text-emerald-800 border-emerald-300",
  },
  CANCELLED: {
    label: "Cancelled",
    classes: "bg-rose-50 text-rose-700 border-rose-200",
  },
  EXPIRED: {
    label: "Expired",
    classes: "bg-amber-50 text-amber-800 border-amber-200",
  },
};

export function StatusBadge({ status }: { status: ConsignmentStatus }) {
  const style = STATUS_STYLES[status] ?? STATUS_STYLES.CREATED;
  return (
    <span
      className={`inline-flex items-center rounded-[5px] border px-2.5 py-0.5 text-xs font-semibold ${style.classes}`}
    >
      {style.label}
    </span>
  );
}

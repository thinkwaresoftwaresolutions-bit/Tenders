"use client";

import {
  TENDER_STATUS_LABELS,
  TENDER_STATUS_COLORS,
  BILL_STATUS_LABELS,
  BILL_STATUS_COLORS,
  EMD_STATUS_LABELS,
  EMD_STATUS_COLORS,
  USER_ROLE_LABELS,
} from "@/constants/tenderConstants";

export function StatusBadge({ status, type = "tender" }) {
  let label = status || "-";
  let colorClass = "bg-slate-100 text-slate-700 border-slate-200";

  if (type === "tender") {
    label = TENDER_STATUS_LABELS[status] || status;
    colorClass = TENDER_STATUS_COLORS[status] || colorClass;
  } else if (type === "bill") {
    label = BILL_STATUS_LABELS[status] || status;
    colorClass = BILL_STATUS_COLORS[status] || colorClass;
  } else if (type === "emd") {
    label = EMD_STATUS_LABELS[status] || status;
    colorClass = EMD_STATUS_COLORS[status] || colorClass;
  } else if (type === "role") {
    label = USER_ROLE_LABELS[status] || status;
    colorClass =
      status === "ADMIN"
        ? "bg-emerald-50 text-[#0b6e4f] border-emerald-200"
        : status === "MANAGER"
        ? "bg-indigo-50 text-indigo-700 border-indigo-200"
        : "bg-slate-100 text-slate-700 border-slate-200";
  } else if (type === "active") {
    const isActive = status === true || status === "ACTIVE";
    label = isActive ? "Active" : "Inactive";
    colorClass = isActive
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : "bg-slate-100 text-slate-600 border-slate-200";
  }

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${colorClass}`}
    >
      {label}
    </span>
  );
}

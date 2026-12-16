"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

export const PAGE_SIZE_OPTIONS = [
  { value: 10, label: "10" },
  { value: 20, label: "20" },
  { value: 25, label: "25" },
  { value: 50, label: "50" },
  { value: 100, label: "100" },
  { value: "ALL", label: "All" },
];

export function resolvePageSize(pageSize, totalItems = 0) {
  if (pageSize === "ALL") {
    return Math.max(1, Number(totalItems || 0));
  }
  const num = Number(pageSize);
  return Number.isFinite(num) && num > 0 ? num : 10;
}

export function PageSizeSelect({
  value,
  onChange,
  label = "Show:",
  suffix = "per page",
  className = "",
}) {
  return (
    <label
      className={`inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap ${className}`}
    >
      <span>{label}</span>
      <select
        value={String(value)}
        onChange={(e) => {
          const v = e.target.value;
          onChange(v === "ALL" ? "ALL" : Number(v));
        }}
        className="px-2 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f] cursor-pointer"
      >
        {PAGE_SIZE_OPTIONS.map((opt) => (
          <option key={String(opt.value)} value={String(opt.value)}>
            {opt.label}
          </option>
        ))}
      </select>
      {suffix && <span className="text-[11px] text-slate-500">{suffix}</span>}
    </label>
  );
}

export function Pagination({
  currentPage,
  totalItems,
  pageSize = 10,
  onPageChange,
  onPageSizeChange = null,
}) {
  const effectiveSize = resolvePageSize(pageSize, totalItems);
  const totalPages = Math.max(1, Math.ceil(totalItems / effectiveSize));
  if (totalItems === 0) return null;

  const start = (currentPage - 1) * effectiveSize + 1;
  const end = Math.min(totalItems, currentPage * effectiveSize);

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 bg-slate-50 rounded-b-xl">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-xs text-slate-600">
          Showing <span className="font-semibold text-slate-800">{start}</span> to{" "}
          <span className="font-semibold text-slate-800">{end}</span> of{" "}
          <span className="font-semibold text-slate-800">{totalItems}</span> records
        </p>
        {onPageSizeChange && (
          <PageSizeSelect
            value={pageSize}
            onChange={(nextSize) => onPageSizeChange(nextSize)}
            label="Rows:"
            suffix=""
          />
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage <= 1}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Prev
        </button>
        <span className="text-xs text-slate-600 px-2">
          Page <span className="font-semibold">{currentPage}</span> of {totalPages}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= totalPages}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

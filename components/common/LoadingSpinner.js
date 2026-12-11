"use client";

import { Loader2 } from "lucide-react";

export function LoadingSpinner({ label = "Loading..." }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 gap-2.5 text-slate-500">
      <Loader2 className="h-7 w-7 animate-spin text-[#0b6e4f]" />
      <span className="text-xs font-medium">{label}</span>
    </div>
  );
}

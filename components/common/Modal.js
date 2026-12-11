"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

export function Modal({
  isOpen,
  onClose,
  title,
  subtitle = "",
  children,
  size = "lg",
  footer = null,
}) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const sizeMap = {
    sm: "max-w-md",
    md: "max-w-lg",
    lg: "max-w-2xl",
    xl: "max-w-4xl",
    "2xl": "max-w-[95vw]",
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-2 sm:p-4 overflow-y-auto">
      <div
        className={`w-full ${sizeMap[size] || sizeMap.lg} bg-white rounded-xl border border-slate-200 shadow-xl my-auto max-h-[94vh] flex flex-col`}
      >
        <div className="flex items-start justify-between gap-2 px-3.5 sm:px-5 py-3 sm:py-4 border-b border-slate-200">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-semibold text-slate-900 truncate">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5 break-words">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 shrink-0"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-3.5 sm:px-5 py-3 sm:py-4 overflow-y-auto flex-1">{children}</div>

        {footer && (
          <div className="px-3.5 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 rounded-b-xl flex flex-wrap items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

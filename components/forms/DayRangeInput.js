"use client";

export function DayRangeInput({
  label,
  required = false,
  startValue,
  endValue,
  onStartChange,
  onEndChange,
  startPlaceholder = "25",
  endPlaceholder = "7",
  labelClass = "text-xs font-semibold text-indigo-950",
  borderClass = "border-indigo-300 focus:border-indigo-600",
  inputTextClass = "text-sm",
}) {
  return (
    <div>
      <label className={`block mb-1 ${labelClass}`}>
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      <div className="grid grid-cols-2 gap-1.5">
        <div>
          <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
            Start Date
          </span>
          <input
            type="number"
            min={1}
            max={31}
            step={1}
            required={required}
            value={startValue}
            onChange={(e) => onStartChange(e.target.value)}
            placeholder={startPlaceholder}
            className={`w-full px-2.5 py-2 font-semibold border rounded-lg bg-white focus:outline-none ${inputTextClass} ${borderClass}`}
          />
        </div>
        <div>
          <span className="block text-[10px] font-semibold text-slate-500 mb-0.5">
            End Date
          </span>
          <input
            type="number"
            min={1}
            max={31}
            step={1}
            required={required}
            value={endValue}
            onChange={(e) => onEndChange(e.target.value)}
            placeholder={endPlaceholder}
            className={`w-full px-2.5 py-2 font-semibold border rounded-lg bg-white focus:outline-none ${inputTextClass} ${borderClass}`}
          />
        </div>
      </div>
    </div>
  );
}

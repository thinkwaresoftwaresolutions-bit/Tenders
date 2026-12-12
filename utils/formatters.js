export function formatCurrency(amount) {
  const num = Number(amount || 0);
  if (Number.isNaN(num)) return "₹0";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDate(dateStr) {
  if (!dateStr) return "-";
  try {
    if (typeof dateStr?.toDate === "function") {
      return dateStr.toDate().toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    }
    const parsed = new Date(dateStr.includes("T") ? dateStr : `${dateStr}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return String(dateStr);
    return parsed.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return String(dateStr);
  }
}

export function formatDateTime(value) {
  if (!value) return "-";
  try {
    const d = typeof value?.toDate === "function" ? value.toDate() : new Date(value);
    if (Number.isNaN(d.getTime())) return "-";
    return d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "-";
  }
}

export function parseISODateLocal(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const parsed = new Date(y, m - 1, d);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== y ||
    parsed.getMonth() !== m - 1 ||
    parsed.getDate() !== d
  ) {
    return null;
  }
  return parsed;
}

export function addDaysISO(dateStr, days) {
  const base = parseISODateLocal(dateStr);
  const numDays = Number(days);
  if (!base || !Number.isFinite(numDays)) return "";
  const copy = new Date(base.getTime());
  copy.setDate(copy.getDate() + Math.trunc(numDays));
  const y = copy.getFullYear();
  const m = String(copy.getMonth() + 1).padStart(2, "0");
  const d = String(copy.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getDaysBetween(startDateStr, endDateStr) {
  const start = parseISODateLocal(startDateStr);
  const end = parseISODateLocal(endDateStr);
  if (!start || !end) return null;
  const diffMs = end.getTime() - start.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function getContractMonths(startDateStr, endDateStr) {
  const start = parseISODateLocal(startDateStr);
  const end = parseISODateLocal(endDateStr);
  if (!start || !end || end < start) return null;

  // Inclusive contracts (e.g. 01-Jul to 30-Jun = 12 months): shift end by +1 day
  const endExcl = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1);
  const wholeMonths =
    (endExcl.getFullYear() - start.getFullYear()) * 12 +
    (endExcl.getMonth() - start.getMonth());
  const anchor = new Date(
    start.getFullYear(),
    start.getMonth() + wholeMonths,
    start.getDate()
  );
  const diffDays = Math.round((endExcl.getTime() - anchor.getTime()) / 86400000);

  if (wholeMonths >= 1 && Math.abs(diffDays) <= 1) {
    return wholeMonths;
  }
  const totalDays = Math.round((endExcl.getTime() - start.getTime()) / 86400000);
  if (totalDays <= 0) return null;
  const approx = wholeMonths + diffDays / 30;
  return approx > 0 ? Number(approx.toFixed(2)) : Number((totalDays / 30).toFixed(2));
}

export function getMonthlyTenderValue(tenderValue, startDateStr, endDateStr) {
  const val = Number(tenderValue || 0);
  if (!Number.isFinite(val) || val <= 0) return { amount: 0, days: null };
  const totalDays = getDaysBetween(startDateStr, endDateStr);
  if (totalDays === null || totalDays <= 0) return { amount: null, days: null };
  return {
    amount: Number(((val / totalDays) * 30).toFixed(2)),
    days: totalDays,
  };
}

export function getTimeRemainingParts(targetDateStr, nowMs = Date.now()) {
  const target = parseISODateLocal(targetDateStr);
  if (!target) return null;
  const diffMs = target.getTime() - nowMs;
  if (diffMs <= 0) {
    return { totalMs: 0, days: 0, hours: 0, minutes: 0, isExpired: true };
  }
  const totalMinutes = Math.ceil(diffMs / 60000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  return { totalMs: diffMs, days, hours, minutes, isExpired: false };
}

export function getDaysRemaining(endDateStr) {
  if (!endDateStr) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const end = parseISODateLocal(endDateStr) || new Date(`${endDateStr}T00:00:00`);
  if (Number.isNaN(end.getTime())) return null;
  const diffMs = end.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function formatMonthLabel(monthKey) {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return monthKey || "-";
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

export function getMonthOptions(monthsBack = 6, monthsForward = 12) {
  const options = [];
  const now = new Date();
  for (let offset = -monthsBack; offset <= monthsForward; offset++) {
    const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    options.push({
      value: key,
      label: d.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
    });
  }
  return options;
}

export function normalizeKey(str) {
  return String(str || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function toTimestampMillis(val) {
  if (!val) return 0;
  if (typeof val?.toMillis === "function") return val.toMillis();
  if (typeof val?.toDate === "function") return val.toDate().getTime();
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

export function sanitizePhoneInput(value) {
  return String(value || "").replace(/\D/g, "").slice(0, 10);
}

export function isValidOptionalPhone(value) {
  const digits = String(value || "").trim();
  return digits === "" || /^\d{10}$/.test(digits);
}

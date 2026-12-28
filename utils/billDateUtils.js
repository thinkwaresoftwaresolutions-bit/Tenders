import {
  BILL_STATUS,
  BILL_STATUS_LABELS,
  TENDER_STATUS,
  TENDER_STATUS_LABELS,
} from "@/constants/tenderConstants";
import {
  formatMonthLabel,
  getCurrentMonthKey,
  getDaysBetween,
  getTodayISO,
} from "@/utils/formatters";

const COMPLETED_BILL_STATUSES = new Set([
  BILL_STATUS.BILL_SENT,
  BILL_STATUS.BILL_RECEIVED,
]);

const PRE_SUPERVISOR_BILL_STATUSES = new Set([
  BILL_STATUS.BILL_NOT_READY,
  BILL_STATUS.BILL_CURRENT,
  BILL_STATUS.BILL_PROCESS,
  BILL_STATUS.BILL_HOLD,
]);

const PRE_DEPARTMENT_SENT_BILL_STATUSES = new Set([
  ...PRE_SUPERVISOR_BILL_STATUSES,
  BILL_STATUS.BILL_SUPERVISOR,
]);

/**
 * Return bill-date overdue evaluation when a Make Current Bill record has not yet
 * reached Send to Supervisor (BILL_SUPERVISOR / BILL_SENT / BILL_RECEIVED) and its
 * billing-month Bill Send window (e.g. "26-2" for Nov 2026 -> due by 2 Dec 2026) has passed.
 */
export function getBillDateOverdueInfo(
  bill,
  tender = null,
  todayISO = getTodayISO()
) {
  if (!bill || !PRE_SUPERVISOR_BILL_STATUSES.has(bill.status)) {
    return null;
  }
  const rawBillDate = tender?.tenderDate || bill.tenderDate || "";
  if (!rawBillDate || !bill.billingMonth) return null;
  const info = evaluateBillDateStatus(bill.billingMonth, rawBillDate, todayISO);
  if (!info || !info.isOverdue) return null;
  return info;
}

/**
 * Compute concrete YYYY-MM-DD cheque receive window for a given billing month.
 * Cheque receive happens in the month following the billing month (e.g. Nov "10-15" -> 10-15 Dec).
 */
export function getChequeWindowForMonth(monthKey, chequeDateRaw) {
  const spec = parseBillDateSpec(chequeDateRaw);
  if (!spec) return null;

  if (spec.mode === "EXACT_DATE") {
    return {
      windowStartDate: spec.exactDate,
      windowEndDate: spec.exactDate,
      wrapsNextMonth: false,
      raw: spec.raw,
    };
  }

  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return null;
  const chequeBaseMonth = shiftMonthKey(monthKey, 1);
  return getBillWindowForMonth(chequeBaseMonth, chequeDateRaw);
}

/**
 * Return cheque-receive overdue evaluation when an active Make Current Bill record
 * has not yet been sent to Bill Department Send (BILL_SENT / BILL_RECEIVED) and its
 * month-wise Cheque Receive Date has passed.
 */
export function getChequeReceiveOverdueInfo(
  bill,
  tender = null,
  todayISO = getTodayISO()
) {
  if (!bill || !PRE_DEPARTMENT_SENT_BILL_STATUSES.has(bill.status)) {
    return null;
  }
  const rawChequeDate =
    tender?.billReceiveDate || bill.billReceiveDate || "10-15";
  if (!rawChequeDate || !bill.billingMonth) return null;
  const win = getChequeWindowForMonth(bill.billingMonth, rawChequeDate);
  if (!win || todayISO <= win.windowEndDate) return null;
  const daysOverdue = Math.max(
    1,
    Number(getDaysBetween(win.windowEndDate, todayISO) || 0)
  );
  return {
    ...win,
    isOverdue: true,
    daysOverdue,
  };
}

const ACTIVE_BILLABLE_TENDER_STATUSES = new Set([
  TENDER_STATUS.TENDER_RECEIVE_RUN,
  TENDER_STATUS.TENDER_HOLD,
  TENDER_STATUS.TENDER_END,
]);

function makeClampedISODate(year, month1Based, day) {
  const lastDay = new Date(year, month1Based, 0).getDate();
  const safeDay = Math.min(Math.max(1, Math.trunc(day)), lastDay);
  return `${year}-${String(month1Based).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`;
}

function shiftMonthKey(monthKey, deltaMonths) {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return "";
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(y, m - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Parse a bill date window like "25-7" (25th of billing month to 7th of next month)
 * or "1-10" (1st to 10th of billing month), or a single day "15".
 */
export function parseBillDateSpec(rawValue) {
  const raw = String(rawValue || "").trim();
  if (!raw) return null;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (isoMatch) {
    return {
      mode: "EXACT_DATE",
      exactDate: raw,
      raw,
    };
  }

  const rangeMatch = /^(\d{1,2})\s*(?:-|to|–|\/)\s*(\d{1,2})$/i.exec(raw);
  if (rangeMatch) {
    const startDay = Number(rangeMatch[1]);
    const endDay = Number(rangeMatch[2]);
    if (
      startDay >= 1 &&
      startDay <= 31 &&
      endDay >= 1 &&
      endDay <= 31
    ) {
      return {
        mode: "DAY_RANGE",
        startDay,
        endDay,
        wrapsNextMonth: endDay < startDay,
        raw: `${startDay}-${endDay}`,
      };
    }
  }

  const singleDayMatch = /^(\d{1,2})$/.exec(raw);
  if (singleDayMatch) {
    const day = Number(singleDayMatch[1]);
    if (day >= 1 && day <= 31) {
      return {
        mode: "DAY_RANGE",
        startDay: day,
        endDay: day,
        wrapsNextMonth: false,
        raw: `${day}`,
      };
    }
  }

  return null;
}

export function splitDayRangeInputs(rawValue) {
  const spec = parseBillDateSpec(rawValue);
  if (spec?.mode === "DAY_RANGE") {
    return {
      start: String(spec.startDay),
      end: String(spec.endDay),
    };
  }
  return { start: "", end: "" };
}

export function combineDayRangeInputs(startRaw, endRaw) {
  const sStr = String(startRaw ?? "").trim();
  const eStr = String(endRaw ?? "").trim();
  if (!sStr && !eStr) {
    return { empty: true, valid: false, value: "" };
  }
  if (!sStr || !eStr) {
    return { empty: false, valid: false, value: "" };
  }
  const s = Number(sStr);
  const e = Number(eStr);
  if (
    !Number.isInteger(s) ||
    !Number.isInteger(e) ||
    s < 1 ||
    s > 31 ||
    e < 1 ||
    e > 31
  ) {
    return { empty: false, valid: false, value: "" };
  }
  return { empty: false, valid: true, value: `${s}-${e}` };
}

/**
 * Compute concrete YYYY-MM-DD start and end dates for a given YYYY-MM billing month.
 */
export function getBillWindowForMonth(monthKey, billDateRaw) {
  const spec = parseBillDateSpec(billDateRaw);
  if (!spec) return null;

  if (spec.mode === "EXACT_DATE") {
    return {
      windowStartDate: spec.exactDate,
      windowEndDate: spec.exactDate,
      wrapsNextMonth: false,
      raw: spec.raw,
    };
  }

  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return null;
  const [y, m] = monthKey.split("-").map(Number);

  const windowStartDate = makeClampedISODate(y, m, spec.startDay);
  let endYear = y;
  let endMonth = m;
  if (spec.wrapsNextMonth) {
    endMonth = m + 1;
    if (endMonth > 12) {
      endYear += 1;
      endMonth = 1;
    }
  }
  const windowEndDate = makeClampedISODate(endYear, endMonth, spec.endDay);

  return {
    windowStartDate,
    windowEndDate,
    wrapsNextMonth: spec.wrapsNextMonth,
    raw: spec.raw,
  };
}

export function evaluateBillDateStatus(
  monthKey,
  billDateRaw,
  todayISO = getTodayISO()
) {
  const win = getBillWindowForMonth(monthKey, billDateRaw);
  if (!win) return null;

  const isOverdue = todayISO > win.windowEndDate;
  const isDueNow =
    todayISO >= win.windowStartDate && todayISO <= win.windowEndDate;
  const daysOverdue = isOverdue
    ? Math.max(1, Number(getDaysBetween(win.windowEndDate, todayISO) || 0))
    : 0;
  const daysLeft = !isOverdue
    ? getDaysBetween(todayISO, win.windowEndDate)
    : 0;

  return {
    ...win,
    isOverdue,
    isDueNow,
    daysOverdue,
    daysLeft,
  };
}

export function isBillCompletedForDateRule(bill) {
  return Boolean(
    bill &&
      (Number(bill.billAmount || 0) > 0 ||
        COMPLETED_BILL_STATUSES.has(bill.status))
  );
}

/**
 * Return all billing records and active tenders whose Bill Date window has expired
 * and whose bill amount has not yet been entered (or reached Department / Receive).
 */
export function getOverBillDateEntries(
  tenders = [],
  bills = [],
  todayISO = getTodayISO()
) {
  const tenderMap = {};
  tenders.forEach((t) => {
    tenderMap[t.id] = t;
  });

  const completedKeys = new Set();
  const seenKeys = new Set();
  const entries = [];

  // 1. Existing billing records where bill amount is not entered yet
  bills.forEach((bill) => {
    const key = `${bill.tenderId}__${bill.billingMonth}`;
    if (isBillCompletedForDateRule(bill)) {
      completedKeys.add(key);
      return;
    }
    const linkedTender = tenderMap[bill.tenderId] || null;
    if (linkedTender?.status === TENDER_STATUS.TENDER_FINAL_END) return;

    const effectiveBillDate =
      bill.tenderDate || linkedTender?.tenderDate || "";
    const statusInfo = evaluateBillDateStatus(
      bill.billingMonth,
      effectiveBillDate,
      todayISO
    );
    if (!statusInfo || !statusInfo.isOverdue) return;

    seenKeys.add(key);
    entries.push({
      rowKey: `bill_${bill.id}`,
      sourceType: "BILL",
      bill,
      tender: linkedTender,
      tenderId: bill.tenderId,
      uniqueId: bill.tenderUniqueId || linkedTender?.uniqueId || "-",
      tenderNumber: bill.tenderNumber || linkedTender?.tenderNumber || "-",
      firmId: bill.firmId || linkedTender?.firmId || "",
      firmName: bill.firmName || linkedTender?.firmName || "-",
      partnerId: bill.partnerId || linkedTender?.partnerId || "",
      partnerIds: bill.partnerIds || linkedTender?.partnerIds || [],
      partnerName: bill.partnerName || linkedTender?.partnerName || "",
      departmentName:
        bill.departmentName || linkedTender?.departmentName || "-",
      workTypeName: bill.workTypeName || linkedTender?.workTypeName || "",
      location: bill.location || linkedTender?.location || "",
      billingMonth: bill.billingMonth,
      billingMonthLabel:
        bill.billingMonthLabel || formatMonthLabel(bill.billingMonth),
      billDateRule: statusInfo.raw,
      windowStartDate: statusInfo.windowStartDate,
      windowEndDate: statusInfo.windowEndDate,
      daysOverdue: statusInfo.daysOverdue,
      tenderValue: Number(
        bill.tenderValue ?? linkedTender?.tenderValue ?? 0
      ),
      billAmount: Number(bill.billAmount || 0),
      status: bill.status,
      statusLabel: BILL_STATUS_LABELS[bill.status] || bill.status,
      statusType: "bill",
    });
  });

  // 2. Active tenders with a Bill Date whose latest due month has passed without a completed/queued bill
  const currMonthKey = getCurrentMonthKey();
  const prevMonthKey = shiftMonthKey(currMonthKey, -1);
  const candidateMonths = [currMonthKey, prevMonthKey].filter(Boolean);

  tenders.forEach((tender) => {
    if (!ACTIVE_BILLABLE_TENDER_STATUSES.has(tender.status)) return;
    if (!tender.tenderDate || !parseBillDateSpec(tender.tenderDate)) return;

    const effectiveStart = tender.tenderStartDate || tender.resultDate || "";
    const effectiveEnd = tender.tenderEndDate || "";
    const startMonthKey = /^\d{4}-\d{2}-\d{2}$/.test(effectiveStart)
      ? effectiveStart.slice(0, 7)
      : "";
    const endMonthKey = /^\d{4}-\d{2}-\d{2}$/.test(effectiveEnd)
      ? effectiveEnd.slice(0, 7)
      : "";

    for (const mk of candidateMonths) {
      if (startMonthKey && mk < startMonthKey) continue;
      if (endMonthKey && mk > endMonthKey) continue;

      const statusInfo = evaluateBillDateStatus(mk, tender.tenderDate, todayISO);
      if (!statusInfo || !statusInfo.isOverdue) continue;
      if (effectiveStart && statusInfo.windowEndDate < effectiveStart) continue;

      const key = `${tender.id}__${mk}`;
      if (completedKeys.has(key) || seenKeys.has(key)) {
        // Already completed or already included above from billingRecords
        break;
      }

      seenKeys.add(key);
      entries.push({
        rowKey: `tender_${tender.id}_${mk}`,
        sourceType: "TENDER",
        bill: null,
        tender,
        tenderId: tender.id,
        uniqueId: tender.uniqueId || "-",
        tenderNumber: tender.tenderNumber || "-",
        firmId: tender.firmId || "",
        firmName: tender.firmName || "-",
        partnerId: tender.partnerId || "",
        partnerIds: tender.partnerIds || [],
        partnerName: tender.partnerName || "",
        departmentName: tender.departmentName || "-",
        workTypeName: tender.workTypeName || "",
        location: tender.location || "",
        billingMonth: mk,
        billingMonthLabel: formatMonthLabel(mk),
        billDateRule: statusInfo.raw,
        windowStartDate: statusInfo.windowStartDate,
        windowEndDate: statusInfo.windowEndDate,
        daysOverdue: statusInfo.daysOverdue,
        tenderValue: Number(tender.tenderValue || 0),
        billAmount: 0,
        status: tender.status,
        statusLabel: `${TENDER_STATUS_LABELS[tender.status] || tender.status} (26 Report Pending)`,
        statusType: "tender",
      });
      break;
    }
  });

  return entries.sort((a, b) => {
    if (b.daysOverdue !== a.daysOverdue) return b.daysOverdue - a.daysOverdue;
    return String(b.uniqueId || "").localeCompare(String(a.uniqueId || ""), undefined, {
      numeric: true,
      sensitivity: "base",
    });
  });
}

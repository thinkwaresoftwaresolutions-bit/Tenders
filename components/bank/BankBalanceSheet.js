"use client";

import { useState, useEffect, useMemo } from "react";
import * as XLSX from "xlsx";
import {
  Scale,
  Download,
  Plus,
  Link2,
  Unlink,
  Sparkles,
  Search,
  CheckCircle2,
  AlertCircle,
  BookOpen,
} from "lucide-react";
import { Modal } from "@/components/common/Modal";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { matchesHubContext } from "@/components/layout/PageContextBar";
import { useToast } from "@/contexts/ToastContext";
import { TENDER_STATUS, USER_ROLES } from "@/constants/tenderConstants";
import { subscribeToTenders, filterTendersForUser } from "@/services/tenderService";
import { subscribeToBillingRecords } from "@/services/billingService";
import {
  subscribeToBillReportSheets,
  sanitizeOtherItems,
} from "@/services/billReportService";
import { subscribeToEmdRecords } from "@/services/emdService";
import {
  addBankLedgerEntry,
  toggleBankLedgerVerify,
  linkBankLedgerSoftwareEntry,
  normalizeLedgerEntry,
} from "@/services/bankService";
import {
  formatCurrency,
  formatDate,
  formatMonthLabel,
  getTodayISO,
} from "@/utils/formatters";

function toNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

function toIsoDateOnly(val) {
  if (!val) return "";
  if (typeof val?.toDate === "function") {
    return val.toDate().toISOString().slice(0, 10);
  }
  if (typeof val?.seconds === "number") {
    return new Date(val.seconds * 1000).toISOString().slice(0, 10);
  }
  if (typeof val === "string") {
    return val.slice(0, 10);
  }
  return "";
}

function scopeListByUser(list, userProfile) {
  if (
    !userProfile ||
    userProfile.role === USER_ROLES.ADMIN ||
    userProfile.role === USER_ROLES.MANAGER
  ) {
    return list;
  }
  const uid = userProfile.uid || userProfile.id;
  const firms = userProfile.assignedFirmIds || [];
  const depts = userProfile.assignedDepartmentIds || [];
  if (firms.length === 0 && depts.length === 0) {
    return list.filter(
      (r) => r.createdBy === uid || (r.assignedUserIds || []).includes(uid)
    );
  }
  return list.filter(
    (r) =>
      r.createdBy === uid ||
      (r.assignedUserIds || []).includes(uid) ||
      firms.includes(r.firmId) ||
      depts.includes(r.departmentId)
  );
}

/**
 * Tally-style Bank vs Software Reconciliation & Balance Sheet view inside the Bank module.
 */
export function BankBalanceSheet({ accounts = [], userProfile, hubContext }) {
  const toast = useToast();

  const [tenders, setTenders] = useState([]);
  const [bills, setBills] = useState([]);
  const [sheets, setSheets] = useState([]);
  const [emds, setEmds] = useState([]);
  const [loadingSoftware, setLoadingSoftware] = useState(true);

  const [selectedBankId, setSelectedBankId] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [search, setSearch] = useState("");
  const [activeSubView, setActiveSubView] = useState("tally"); // "tally" | "balance-sheet"
  const [submitting, setSubmitting] = useState(false);

  // Match picker modal state (when matching an existing Bank entry to a Software entry)
  const [matchingBankRow, setMatchingBankRow] = useState(null);
  const [matchSearch, setMatchSearch] = useState("");

  // Tally voucher popup state (create new Bank entry & optionally link to a Software entry)
  const [voucherModalOpen, setVoucherModalOpen] = useState(false);
  const [voucherAccountId, setVoucherAccountId] = useState("");
  const [voucherMode, setVoucherMode] = useState("SEND");
  const [voucherDate, setVoucherDate] = useState(() => getTodayISO());
  const [voucherAmount, setVoucherAmount] = useState("");
  const [voucherRemark, setVoucherRemark] = useState("");
  const [voucherSoftwareKey, setVoucherSoftwareKey] = useState("");
  const [voucherVerify, setVoucherVerify] = useState("Verify");

  useEffect(() => {
    if (!userProfile) return;
    let loaded = 0;
    const markLoaded = () => {
      loaded += 1;
      if (loaded >= 4) setLoadingSoftware(false);
    };

    const unsubT = subscribeToTenders((list) => {
      setTenders(filterTendersForUser(list, userProfile));
      markLoaded();
    });
    const unsubB = subscribeToBillingRecords((list) => {
      setBills(scopeListByUser(list, userProfile));
      markLoaded();
    });
    const unsubS = subscribeToBillReportSheets((list) => {
      setSheets(list || []);
      markLoaded();
    });
    const unsubE = subscribeToEmdRecords((list) => {
      setEmds(scopeListByUser(list, userProfile));
      markLoaded();
    });

    return () => {
      unsubT();
      unsubB();
      unsubS();
      unsubE();
    };
  }, [userProfile]);

  const scopedAccounts = useMemo(() => {
    return accounts.filter((acc) => {
      if (hubContext?.firmId && hubContext.firmId !== "ALL") {
        const firmMatches = acc.firmId
          ? acc.firmId === hubContext.firmId
          : Boolean(
              hubContext.firmName &&
                acc.firmName &&
                acc.firmName.toLowerCase() === hubContext.firmName.toLowerCase()
            );
        if (!firmMatches) return false;
      }
      return true;
    });
  }, [accounts, hubContext]);

  const effectiveBankId = useMemo(() => {
    if (selectedBankId === "ALL") return "ALL";
    return scopedAccounts.some((a) => a.id === selectedBankId)
      ? selectedBankId
      : "ALL";
  }, [selectedBankId, scopedAccounts]);

  const activeAccounts = useMemo(() => {
    if (effectiveBankId === "ALL") return scopedAccounts;
    return scopedAccounts.filter((a) => a.id === effectiveBankId);
  }, [scopedAccounts, effectiveBankId]);

  const accountById = useMemo(() => {
    const map = {};
    scopedAccounts.forEach((a) => {
      map[a.id] = a;
    });
    return map;
  }, [scopedAccounts]);

  // Build chronological Bank Ledger Daybook rows across activeAccounts
  const { bankDaybookRows, bankSummary } = useMemo(() => {
    const baseOpening = activeAccounts.reduce(
      (sum, acc) => sum + toNum(acc.openingBalance),
      0
    );

    const flat = [];
    activeAccounts.forEach((acc) => {
      const entries = Array.isArray(acc.ledgerEntries) ? acc.ledgerEntries : [];
      entries.forEach((raw, idx) => {
        const e = normalizeLedgerEntry(raw);
        flat.push({
          ...e,
          accountId: acc.id,
          account: acc,
          bankLabel: `${acc.bankName} (${acc.accountNumber})`,
          firmId: acc.firmId || "",
          firmName: acc.firmName || "",
          _idx: idx,
        });
      });
    });

    // Sort chronologically ascending (oldest -> newest) for Tally running balance
    flat.sort((a, b) => {
      const cmp = String(a.date || "").localeCompare(String(b.date || ""));
      if (cmp !== 0) return cmp;
      const ca = String(a.createdAt || "");
      const cb = String(b.createdAt || "");
      if (ca !== cb) return ca.localeCompare(cb);
      return a._idx - b._idx;
    });

    // Opening balance carried forward before fromDate (if filtered)
    let running = baseOpening;
    let periodOpening = baseOpening;
    const rowsBeforeFrom = [];
    const rowsInPeriod = [];

    flat.forEach((item) => {
      const nextRunning = toNum(running + item.paymentReceived - item.paymentSend);
      const isBeforeFrom = Boolean(fromDate && item.date && item.date < fromDate);
      const isAfterTo = Boolean(toDate && item.date && item.date > toDate);

      if (isBeforeFrom) {
        running = nextRunning;
        periodOpening = nextRunning;
        rowsBeforeFrom.push(item);
        return;
      }
      if (isAfterTo) return;

      running = nextRunning;
      const isSend = item.paymentSend > 0 || (item.paymentReceived <= 0 && item.type === "LESS");
      const amount = isSend ? item.paymentSend : item.paymentReceived;
      const remark = isSend
        ? item.paymentSendRemark || item.particulars || ""
        : item.paymentReceivedRemark || item.particulars || "";
      const isMatched = Boolean(item.linkedSoftwareKey);
      const matchDiff = isMatched
        ? toNum(amount - toNum(item.linkedSoftwareAmount))
        : 0;

      rowsInPeriod.push({
        ...item,
        kind: isSend ? "OUTFLOW" : "INFLOW",
        amount,
        remark,
        runningBalance: running,
        isMatched,
        matchDiff,
      });
    });

    const totalIn = toNum(
      rowsInPeriod.reduce((s, r) => s + r.paymentReceived, 0)
    );
    const totalOut = toNum(
      rowsInPeriod.reduce((s, r) => s + r.paymentSend, 0)
    );
    const closing = toNum(periodOpening + totalIn - totalOut);

    const matchedIn = toNum(
      rowsInPeriod
        .filter((r) => r.kind === "INFLOW" && r.isMatched)
        .reduce((s, r) => s + r.paymentReceived, 0)
    );
    const matchedOut = toNum(
      rowsInPeriod
        .filter((r) => r.kind === "OUTFLOW" && r.isMatched)
        .reduce((s, r) => s + r.paymentSend, 0)
    );
    const unmatchedIn = toNum(totalIn - matchedIn);
    const unmatchedOut = toNum(totalOut - matchedOut);

    return {
      bankDaybookRows: rowsInPeriod,
      bankSummary: {
        openingBalance: toNum(periodOpening),
        totalIn,
        totalOut,
        closingBalance: closing,
        matchedCount: rowsInPeriod.filter((r) => r.isMatched).length,
        unmatchedCount: rowsInPeriod.filter((r) => !r.isMatched).length,
        matchedIn,
        matchedOut,
        unmatchedIn,
        unmatchedOut,
        priorCount: rowsBeforeFrom.length,
      },
    };
  }, [activeAccounts, fromDate, toDate]);

  // Build unified Software Entries from Tenders, Billing, Report Sheets & EMD
  const { softwareEntries, pendingReceivablesTotal } = useMemo(() => {
    const tenderById = {};
    tenders.forEach((t) => {
      tenderById[t.id] = t;
    });

    // If a single bank account is selected and has a firm, prefer scoping software entries to that firm
    const selectedAccount =
      effectiveBankId !== "ALL" ? accountById[effectiveBankId] : null;

    const matchesSelectedFirm = (rec) => {
      if (!matchesHubContext(rec, hubContext)) return false;
      if (!selectedAccount?.firmId && !selectedAccount?.firmName) return true;
      if (selectedAccount.firmId && rec.firmId) {
        return rec.firmId === selectedAccount.firmId;
      }
      if (selectedAccount.firmName && rec.firmName) {
        return (
          rec.firmName.toLowerCase() === selectedAccount.firmName.toLowerCase()
        );
      }
      return true;
    };

    const items = [];
    let pendingReceivables = 0;

    // 1. EMD Blocked & Refunds
    emds.forEach((emd) => {
      if (!matchesSelectedFirm(emd)) return;
      const t = tenderById[emd.tenderId] || null;
      const uid = emd.tenderUniqueId || t?.uniqueId || "Tender";
      const amt = toNum(emd.emdAmount || t?.emdAmount);
      const payDate =
        toIsoDateOnly(emd.sentDate) ||
        toIsoDateOnly(t?.submissionDate) ||
        toIsoDateOnly(t?.fillingDate) ||
        toIsoDateOnly(emd.createdAt);

      if (amt > 0) {
        items.push({
          key: `EMD_OUT:${emd.id}`,
          date: payDate,
          firmId: emd.firmId || t?.firmId || "",
          firmName: emd.firmName || t?.firmName || "",
          tenderUniqueId: uid,
          monthLabel: "EMD Deposit",
          category: "EMD Paid",
          label: `${uid} • EMD Paid / Blocked`,
          particulars: emd.departmentName || t?.departmentName || "",
          kind: "OUTFLOW",
          amount: amt,
        });
      }

      const recAmt = toNum(emd.receivedAmount);
      if (emd.status === "EMD_RECEIVED" && recAmt > 0) {
        items.push({
          key: `EMD_IN:${emd.id}`,
          date: toIsoDateOnly(emd.receivedDate) || payDate,
          firmId: emd.firmId || t?.firmId || "",
          firmName: emd.firmName || t?.firmName || "",
          tenderUniqueId: uid,
          monthLabel: "EMD Refund",
          category: "EMD Refund",
          label: `${uid} • EMD Refund Received`,
          particulars: emd.receivedRefNumber
            ? `Ref: ${emd.receivedRefNumber}`
            : emd.departmentName || "",
          kind: "INFLOW",
          amount: recAmt,
        });
      }
    });

    // 2. Security Deposit Blocked (for active tenders without separate EMD entry overlap)
    tenders.forEach((t) => {
      if (!matchesSelectedFirm(t)) return;
      const sdAmt = toNum(t.securityDepositAmount);
      if (sdAmt > 0 && t.securityDepositMode !== "NONE") {
        items.push({
          key: `SD_OUT:${t.id}`,
          date:
            toIsoDateOnly(t.resultDate) ||
            toIsoDateOnly(t.tenderStartDate) ||
            toIsoDateOnly(t.createdAt),
          firmId: t.firmId || "",
          firmName: t.firmName || "",
          tenderUniqueId: t.uniqueId || "Tender",
          monthLabel: "Security Deposit",
          category: "Security Deposit",
          label: `${t.uniqueId || "Tender"} • Security Deposit (${t.securityDepositMode || "SD"})`,
          particulars: t.departmentName || "",
          kind: "OUTFLOW",
          amount: sdAmt,
        });
      }
    });

    // 3. Billing Receipts (Payment Receive / Partial Receipts) & Pending Receivables
    const sheetByKey = {};
    sheets.forEach((s) => {
      if (s.tenderId && s.billingMonth) {
        sheetByKey[`${s.tenderId}_${s.billingMonth}`] = s;
      }
    });

    const billByKey = {};
    bills.forEach((b) => {
      if (b.tenderId && b.billingMonth) {
        billByKey[`${b.tenderId}_${b.billingMonth}`] = b;
      }
      if (!matchesSelectedFirm(b)) return;
      const t = tenderById[b.tenderId] || null;
      const uid = b.tenderUniqueId || t?.uniqueId || "Tender";
      const mLabel =
        b.billingMonthLabel && !/^\d{4}-\d{2}$/.test(b.billingMonthLabel)
          ? b.billingMonthLabel
          : b.billingMonth
          ? formatMonthLabel(b.billingMonth)
          : "-";

      const rep = sheetByKey[`${b.tenderId}_${b.billingMonth}`] || null;
      const receipts = Array.isArray(b.paymentReceipts) ? b.paymentReceipts : [];

      if (receipts.length > 0) {
        receipts.forEach((pr, idx) => {
          const amt = toNum(pr.amount);
          if (!(amt > 0)) return;
          items.push({
            key: `BILL_REC:${b.id}:${idx}`,
            date: toIsoDateOnly(pr.date) || toIsoDateOnly(b.lastReceivedDate),
            firmId: b.firmId || t?.firmId || "",
            firmName: b.firmName || t?.firmName || "",
            tenderUniqueId: uid,
            monthLabel: mLabel,
            category: "Cheque Received",
            label: `${uid} (${mLabel}) • Cheque / Payment Received`,
            particulars: pr.refNumber
              ? `Bill ${b.billNumber || "-"} • Ref: ${pr.refNumber}`
              : `Bill ${b.billNumber || "-"}`,
            kind: "INFLOW",
            amount: amt,
          });
        });
      } else {
        const recvAmt =
          toNum(b.receivedAmount) > 0
            ? toNum(b.receivedAmount)
            : toNum(rep?.bReceiveCheque);
        if (recvAmt > 0) {
          items.push({
            key: `BILL_REC:${b.id}:0`,
            date: toIsoDateOnly(b.lastReceivedDate) || toIsoDateOnly(rep?.bChequeDate),
            firmId: b.firmId || t?.firmId || "",
            firmName: b.firmName || t?.firmName || "",
            tenderUniqueId: uid,
            monthLabel: mLabel,
            category: "Cheque Received",
            label: `${uid} (${mLabel}) • Cheque / Payment Received`,
            particulars: `Bill ${b.billNumber || rep?.bBillNo || "-"}`,
            kind: "INFLOW",
            amount: recvAmt,
          });
        }
      }

      // Track pending receivable on billed items
      const billedAmt =
        toNum(b.billAmount) > 0
          ? toNum(b.billAmount)
          : toNum(rep?.bBillAmountWithoutTax) + toNum(rep?.bGst18);
      const recvTotal =
        toNum(b.receivedAmount) > 0
          ? toNum(b.receivedAmount)
          : toNum(rep?.bReceiveCheque);
      const dedTotal =
        toNum(b.tdsAmount) +
        toNum(b.gstDeductionAmount) +
        toNum(b.differenceAmount);
      const due = billedAmt - (recvTotal + dedTotal);
      if (due > 0 && t?.status !== TENDER_STATUS.TENDER_FINAL_END) {
        pendingReceivables += due;
      }
    });

    // 4. Report Sheets (Salary Paid, PF, ESIC, GST 18%, T&T / Other)
    sheets.forEach((rep) => {
      const t = tenderById[rep.tenderId] || null;
      const b = billByKey[`${rep.tenderId}_${rep.billingMonth}`] || null;
      const scopeRef = b || t;
      if (!scopeRef || !matchesSelectedFirm(scopeRef)) return;

      const uid = b?.tenderUniqueId || t?.uniqueId || "Tender";
      const firmId = scopeRef.firmId || "";
      const firmName = scopeRef.firmName || "";
      const mKey = rep.billingMonth || "";
      const mLabel = mKey ? formatMonthLabel(mKey) : "-";
      const fallbackDate =
        toIsoDateOnly(b?.departmentSendDate) ||
        toIsoDateOnly(rep.bBillDate) ||
        (mKey && /^\d{4}-\d{2}$/.test(mKey) ? `${mKey}-28` : "");

      const salary =
        toNum(rep.aPaidSalary) > 0
          ? toNum(rep.aPaidSalary)
          : toNum(rep.aThisMonthSalary);
      if (salary > 0) {
        items.push({
          key: `SHEET_SAL:${rep.id}`,
          date: fallbackDate,
          firmId,
          firmName,
          tenderUniqueId: uid,
          monthLabel: mLabel,
          category: "Salary Paid",
          label: `${uid} (${mLabel}) • Staff Salary Paid`,
          particulars: "Sheet A (Attendance & Salary)",
          kind: "OUTFLOW",
          amount: salary,
        });
      }

      const pf = toNum(rep.cPfAmount);
      if (pf > 0) {
        items.push({
          key: `SHEET_PF:${rep.id}`,
          date: fallbackDate,
          firmId,
          firmName,
          tenderUniqueId: uid,
          monthLabel: mLabel,
          category: "PF Paid",
          label: `${uid} (${mLabel}) • PF Paid`,
          particulars: "Sheet C (PF & ESIC)",
          kind: "OUTFLOW",
          amount: pf,
        });
      }

      const esic = toNum(rep.cEsicAmount);
      if (esic > 0) {
        items.push({
          key: `SHEET_ESIC:${rep.id}`,
          date: fallbackDate,
          firmId,
          firmName,
          tenderUniqueId: uid,
          monthLabel: mLabel,
          category: "ESIC Paid",
          label: `${uid} (${mLabel}) • ESIC Paid`,
          particulars: "Sheet C (PF & ESIC)",
          kind: "OUTFLOW",
          amount: esic,
        });
      }

      const gst18 = toNum(rep.bGst18);
      if (gst18 > 0) {
        items.push({
          key: `SHEET_GST:${rep.id}`,
          date: toIsoDateOnly(rep.bBillDate) || fallbackDate,
          firmId,
          firmName,
          tenderUniqueId: uid,
          monthLabel: mLabel,
          category: "GST 18% Paid",
          label: `${uid} (${mLabel}) • GST 18% Tax`,
          particulars: "Sheet B (Bill & Cheque)",
          kind: "OUTFLOW",
          amount: gst18,
        });
      }

      const otherItems = sanitizeOtherItems(rep.dOtherItems);
      if (otherItems.length > 0) {
        otherItems.forEach((it, idx) => {
          const amt = toNum(it.amount);
          if (!(amt > 0)) return;
          items.push({
            key: `SHEET_OTHER:${rep.id}:${idx}`,
            date: fallbackDate,
            firmId,
            firmName,
            tenderUniqueId: uid,
            monthLabel: mLabel,
            category: "Other / T&T",
            label: `${uid} (${mLabel}) • ${it.name || "Other Expense"}`,
            particulars: "Sheet D (T & T File)",
            kind: "OUTFLOW",
            amount: amt,
          });
        });
      } else if (toNum(rep.dOther) > 0) {
        items.push({
          key: `SHEET_OTHER:${rep.id}:0`,
          date: fallbackDate,
          firmId,
          firmName,
          tenderUniqueId: uid,
          monthLabel: mLabel,
          category: "Other / T&T",
          label: `${uid} (${mLabel}) • Other Expense`,
          particulars: "Sheet D (T & T File)",
          kind: "OUTFLOW",
          amount: toNum(rep.dOther),
        });
      }
    });

    const filteredByDate = items.filter((it) => {
      if (fromDate && it.date && it.date < fromDate) return false;
      if (toDate && it.date && it.date > toDate) return false;
      return true;
    });

    filteredByDate.sort((a, b) =>
      String(a.date || "").localeCompare(String(b.date || ""))
    );

    return {
      softwareEntries: filteredByDate,
      pendingReceivablesTotal: toNum(pendingReceivables),
    };
  }, [
    tenders,
    bills,
    sheets,
    emds,
    hubContext,
    effectiveBankId,
    accountById,
    fromDate,
    toDate,
  ]);

  // All linked software keys across ALL bank accounts (so one software entry isn't double-matched)
  const linkedSoftwareMap = useMemo(() => {
    const map = {};
    scopedAccounts.forEach((acc) => {
      const entries = Array.isArray(acc.ledgerEntries) ? acc.ledgerEntries : [];
      entries.forEach((raw) => {
        const e = normalizeLedgerEntry(raw);
        if (e.linkedSoftwareKey) {
          map[e.linkedSoftwareKey] = {
            bankLabel: `${acc.bankName} (${acc.accountNumber})`,
            entryId: e.id,
            date: e.date,
          };
        }
      });
    });
    return map;
  }, [scopedAccounts]);

  const unmatchedSoftwareEntries = useMemo(
    () => softwareEntries.filter((it) => !linkedSoftwareMap[it.key]),
    [softwareEntries, linkedSoftwareMap]
  );

  // Software breakdown totals & perfectly balanced Tally Balance Sheet numbers
  const balanceSheetData = useMemo(() => {
    let swChequeIn = 0;
    let swEmdRefund = 0;
    let swSalary = 0;
    let swPf = 0;
    let swEsic = 0;
    let swGst = 0;
    let swOther = 0;
    let swEmdBlocked = 0;
    let swSdBlocked = 0;

    softwareEntries.forEach((it) => {
      if (it.category === "Cheque Received") swChequeIn += it.amount;
      else if (it.category === "EMD Refund") swEmdRefund += it.amount;
      else if (it.category === "Salary Paid") swSalary += it.amount;
      else if (it.category === "PF Paid") swPf += it.amount;
      else if (it.category === "ESIC Paid") swEsic += it.amount;
      else if (it.category === "GST 18% Paid") swGst += it.amount;
      else if (it.category === "Other / T&T") swOther += it.amount;
      else if (it.category === "EMD Paid") swEmdBlocked += it.amount;
      else if (it.category === "Security Deposit") swSdBlocked += it.amount;
    });

    const swTotalIn = toNum(swChequeIn + swEmdRefund);
    const swTotalOut = toNum(
      swSalary + swPf + swEsic + swGst + swOther + swEmdBlocked + swSdBlocked
    );

    const pendingSoftwareOut = toNum(swTotalOut - bankSummary.matchedOut);
    const pendingSoftwareIn = toNum(swTotalIn - bankSummary.matchedIn);

    const leftRows = [
      {
        group: "Capital Account",
        label: "Opening Bank Balance (Funds Available)",
        amount: bankSummary.openingBalance,
      },
      {
        group: "Software Receipts (+)",
        label: "Cheque / Bill Payment Received",
        amount: toNum(swChequeIn),
      },
      {
        group: "Software Receipts (+)",
        label: "EMD Refund Received",
        amount: toNum(swEmdRefund),
      },
      {
        group: "Bank Credits (Unmatched)",
        label: "Direct / Other Bank Deposits",
        amount: bankSummary.unmatchedIn,
      },
      {
        group:
          pendingSoftwareOut >= 0
            ? "Unpaid / Unreconciled Payables"
            : "Over-Matched Bank Debits Adjustment",
        label: "Software Outflows Pending Bank Match",
        amount: pendingSoftwareOut,
      },
    ];

    const rightRows = [
      ...activeAccounts.map((acc) => {
        const accRows = bankDaybookRows.filter((r) => r.accountId === acc.id);
        const accLastBal =
          accRows.length > 0
            ? accRows[accRows.length - 1].runningBalance
            : toNum(acc.openingBalance);
        return {
          group: "Cash / Bank Closing",
          label: `${acc.bankName} (${acc.accountNumber}) — ${acc.firmName}`,
          amount: toNum(accLastBal),
        };
      }),
      {
        group: "Software Expenses (-)",
        label: "Staff Salary Paid (Sheet A)",
        amount: toNum(swSalary),
      },
      {
        group: "Software Expenses (-)",
        label: "PF Contribution Paid (Sheet C)",
        amount: toNum(swPf),
      },
      {
        group: "Software Expenses (-)",
        label: "ESIC Contribution Paid (Sheet C)",
        amount: toNum(swEsic),
      },
      {
        group: "Software Expenses (-)",
        label: "GST 18% Paid (Sheet B)",
        amount: toNum(swGst),
      },
      {
        group: "Software Expenses (-)",
        label: "T&T / Other Expenses (Sheet D)",
        amount: toNum(swOther),
      },
      {
        group: "Deposits Blocked (Assets)",
        label: "EMD Deposited",
        amount: toNum(swEmdBlocked),
      },
      {
        group: "Deposits Blocked (Assets)",
        label: "Security Deposit Blocked",
        amount: toNum(swSdBlocked),
      },
      {
        group: "Bank Debits (Unmatched)",
        label: "Other Bank Payments / Withdrawals",
        amount: bankSummary.unmatchedOut,
      },
      {
        group:
          pendingSoftwareIn >= 0
            ? "Receipts Pending Bank Match"
            : "Over-Matched Bank Credits Adjustment",
        label: "Software Receipts Pending in Bank",
        amount: pendingSoftwareIn,
      },
    ];

    const leftTotal = toNum(leftRows.reduce((s, r) => s + r.amount, 0));
    const rightTotal = toNum(rightRows.reduce((s, r) => s + r.amount, 0));

    return {
      swTotalIn,
      swTotalOut,
      swNetSurplus: toNum(swTotalIn - swTotalOut),
      leftRows,
      rightRows,
      leftTotal,
      rightTotal,
      diff: toNum(leftTotal - rightTotal),
    };
  }, [softwareEntries, bankSummary, activeAccounts, bankDaybookRows]);

  const visibleBankRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bankDaybookRows;
    return bankDaybookRows.filter(
      (r) =>
        (r.bankLabel || "").toLowerCase().includes(q) ||
        (r.firmName || "").toLowerCase().includes(q) ||
        (r.remark || "").toLowerCase().includes(q) ||
        (r.linkedSoftwareLabel || "").toLowerCase().includes(q) ||
        String(r.amount || "").includes(q) ||
        (r.date || "").includes(q)
    );
  }, [bankDaybookRows, search]);

  const visibleUnmatchedSoftware = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return unmatchedSoftwareEntries;
    return unmatchedSoftwareEntries.filter(
      (it) =>
        (it.label || "").toLowerCase().includes(q) ||
        (it.particulars || "").toLowerCase().includes(q) ||
        (it.firmName || "").toLowerCase().includes(q) ||
        (it.category || "").toLowerCase().includes(q) ||
        String(it.amount || "").includes(q) ||
        (it.date || "").includes(q)
    );
  }, [unmatchedSoftwareEntries, search]);

  const matchCandidates = useMemo(() => {
    if (!matchingBankRow) return [];
    const q = matchSearch.trim().toLowerCase();
    const candidates = softwareEntries.filter((it) => {
      if (it.kind !== matchingBankRow.kind) return false;
      const alreadyLinkedElsewhere =
        linkedSoftwareMap[it.key] &&
        linkedSoftwareMap[it.key].entryId !== matchingBankRow.id;
      if (alreadyLinkedElsewhere) return false;
      if (!q) return true;
      return (
        (it.label || "").toLowerCase().includes(q) ||
        (it.particulars || "").toLowerCase().includes(q) ||
        (it.firmName || "").toLowerCase().includes(q) ||
        String(it.amount || "").includes(q)
      );
    });
    // Exact amount matches at the top
    return candidates.sort((a, b) => {
      const da = Math.abs(a.amount - matchingBankRow.amount);
      const db = Math.abs(b.amount - matchingBankRow.amount);
      if (da !== db) return da - db;
      return String(b.date || "").localeCompare(String(a.date || ""));
    });
  }, [matchingBankRow, matchSearch, softwareEntries, linkedSoftwareMap]);

  const handleAutoMatch = async () => {
    const unmatchedBank = bankDaybookRows.filter((r) => !r.isMatched && r.amount > 0);
    if (unmatchedBank.length === 0 || unmatchedSoftwareEntries.length === 0) {
      toast.info("Auto-match ke liye unmatched bank aur software entries honi chahiye.");
      return;
    }

    const usedSw = new Set();
    const pairs = [];

    for (const br of unmatchedBank) {
      const match = unmatchedSoftwareEntries.find((sw) => {
        if (usedSw.has(sw.key)) return false;
        if (sw.kind !== br.kind) return false;
        if (Math.abs(sw.amount - br.amount) > 0.01) return false;
        if (br.firmId && sw.firmId && br.firmId !== sw.firmId) return false;
        return true;
      });
      if (match) {
        usedSw.add(match.key);
        pairs.push({ bankRow: br, sw: match });
      }
    }

    if (pairs.length === 0) {
      toast.info("Exact amount wali koi matching entry nahi mili — manual 'Match' button se link kar sakte hain.");
      return;
    }

    setSubmitting(true);
    try {
      for (const { bankRow, sw } of pairs) {
        await linkBankLedgerSoftwareEntry(
          bankRow.account,
          bankRow.id,
          sw,
          userProfile
        );
      }
      toast.success(`${pairs.length} Bank entry ko Software entries se auto-match kar diya gaya.`);
    } catch (err) {
      toast.error(err?.message || "Auto-match failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLinkCandidate = async (swItem) => {
    if (!matchingBankRow) return;
    setSubmitting(true);
    try {
      await linkBankLedgerSoftwareEntry(
        matchingBankRow.account,
        matchingBankRow.id,
        swItem,
        userProfile
      );
      toast.success("Bank entry ko Software entry se match kar diya gaya.");
      setMatchingBankRow(null);
      setMatchSearch("");
    } catch (err) {
      toast.error(err?.message || "Failed to match entry.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnlinkEntry = async (bankRow) => {
    setSubmitting(true);
    try {
      await linkBankLedgerSoftwareEntry(
        bankRow.account,
        bankRow.id,
        null,
        userProfile
      );
      toast.success("Software match unlink kar diya gaya.");
    } catch (err) {
      toast.error(err?.message || "Failed to unlink entry.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleVerify = async (bankRow) => {
    try {
      await toggleBankLedgerVerify(bankRow.account, bankRow.id, userProfile);
    } catch (err) {
      toast.error(err?.message || "Failed to update verify status.");
    }
  };

  const openVoucherPopup = (mode = "SEND", prefillSw = null) => {
    const defaultAccId =
      effectiveBankId !== "ALL"
        ? effectiveBankId
        : scopedAccounts[0]?.id || "";
    setVoucherAccountId(defaultAccId);
    setVoucherMode(prefillSw ? (prefillSw.kind === "OUTFLOW" ? "SEND" : "RECEIVED") : mode);
    setVoucherDate(prefillSw?.date || getTodayISO());
    setVoucherAmount(prefillSw ? String(prefillSw.amount) : "");
    setVoucherRemark(
      prefillSw
        ? `${prefillSw.label}${prefillSw.particulars ? ` — ${prefillSw.particulars}` : ""}`
        : ""
    );
    setVoucherSoftwareKey(prefillSw?.key || "");
    setVoucherVerify("Verify");
    setVoucherModalOpen(true);
  };

  const handleSaveVoucher = async (e) => {
    e.preventDefault();
    const targetAccount = accountById[voucherAccountId];
    if (!targetAccount) {
      toast.error("Bank account select karna zaroori hai.");
      return;
    }
    const amt = Number(voucherAmount || 0);
    if (!(amt > 0)) {
      toast.error("Valid amount enter karein.");
      return;
    }
    const linkedSw = voucherSoftwareKey
      ? softwareEntries.find((s) => s.key === voucherSoftwareKey) || null
      : null;

    setSubmitting(true);
    try {
      await addBankLedgerEntry(
        targetAccount,
        {
          date: voucherDate || getTodayISO(),
          paymentSend: voucherMode === "SEND" ? amt : 0,
          paymentSendRemark: voucherMode === "SEND" ? voucherRemark : "",
          paymentReceived: voucherMode === "RECEIVED" ? amt : 0,
          paymentReceivedRemark: voucherMode === "RECEIVED" ? voucherRemark : "",
          verifyStatus: voucherVerify,
          ...(linkedSw
            ? {
                linkedSoftwareKey: linkedSw.key,
                linkedSoftwareLabel: linkedSw.label,
                linkedSoftwareAmount: linkedSw.amount,
                linkedSoftwareKind: linkedSw.kind,
                linkedSoftwareDate: linkedSw.date,
              }
            : {}),
        },
        userProfile
      );
      toast.success("Tally Bank entry save ho gai.");
      setVoucherModalOpen(false);
    } catch (err) {
      toast.error(err?.message || "Failed to save Tally entry.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportBalanceSheetExcel = () => {
    const wb = XLSX.utils.book_new();

    const daybookRows = [
      {
        "S.No": "-",
        Date: fromDate || "-",
        "Bank Account":
          effectiveBankId === "ALL"
            ? "All Selected Banks"
            : accountById[effectiveBankId]?.bankName || "-",
        Particulars: "Opening Balance (B/F)",
        "Payment Send (-)": 0,
        "Payment Received (+)": 0,
        "Running Balance": bankSummary.openingBalance,
        "Matched Software Entry": "-",
        Status: "-",
      },
      ...visibleBankRows.map((r, idx) => ({
        "S.No": idx + 1,
        Date: formatDate(r.date),
        "Bank Account": r.bankLabel,
        Particulars: r.remark || "-",
        "Payment Send (-)": r.paymentSend,
        "Payment Received (+)": r.paymentReceived,
        "Running Balance": r.runningBalance,
        "Matched Software Entry": r.linkedSoftwareLabel || "Unmatched",
        Status: `${r.verifyStatus}${r.isMatched ? " (Matched)" : " (Unmatched)"}`,
      })),
    ];
    const ws1 = XLSX.utils.json_to_sheet(daybookRows);
    XLSX.utils.book_append_sheet(wb, ws1, "Tally Daybook & Match");

    const maxLen = Math.max(
      balanceSheetData.leftRows.length,
      balanceSheetData.rightRows.length
    );
    const bsRows = [];
    for (let i = 0; i < maxLen; i++) {
      const l = balanceSheetData.leftRows[i];
      const r = balanceSheetData.rightRows[i];
      bsRows.push({
        "Liabilities / Sources": l ? `${l.group}: ${l.label}` : "",
        "Amount (₹) ": l ? l.amount : "",
        "Assets / Payments": r ? `${r.group}: ${r.label}` : "",
        "Amount (₹)": r ? r.amount : "",
      });
    }
    bsRows.push({
      "Liabilities / Sources": "TOTAL",
      "Amount (₹) ": balanceSheetData.leftTotal,
      "Assets / Payments": "TOTAL",
      "Amount (₹)": balanceSheetData.rightTotal,
    });
    const ws2 = XLSX.utils.json_to_sheet(bsRows);
    XLSX.utils.book_append_sheet(wb, ws2, "Balance Sheet");

    XLSX.writeFile(wb, `Tally_Balance_Sheet_${getTodayISO()}.xlsx`);
    toast.success("Tally Reconciliation & Balance Sheet Excel exported.");
  };

  if (loadingSoftware && accounts.length === 0) {
    return <LoadingSpinner label="Loading Tally Reconciliation & Balance Sheet..." />;
  }

  return (
    <div className="space-y-4">
      {/* Filter & Tally Action Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={effectiveBankId}
              onChange={(e) => setSelectedBankId(e.target.value)}
              className="px-2.5 py-2 text-xs font-bold text-slate-900 bg-white border-2 border-[#0b6e4f] rounded-lg focus:outline-none cursor-pointer min-w-[230px]"
              aria-label="Select Bank Account"
            >
              <option value="ALL">
                All Bank Accounts ({scopedAccounts.length})
              </option>
              {scopedAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.bankName} ({acc.accountNumber}) — {acc.firmName}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-500 font-semibold">From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
              <span className="text-slate-500 font-semibold">To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
              {(fromDate || toDate || search) && (
                <button
                  type="button"
                  onClick={() => {
                    setFromDate("");
                    setToDate("");
                    setSearch("");
                  }}
                  className="px-2 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={handleAutoMatch}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 rounded-lg cursor-pointer disabled:opacity-50"
              title="Automatically link Bank entries with matching Software amounts"
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-700" />
              <span>Auto Match</span>
            </button>
            <button
              type="button"
              onClick={() => openVoucherPopup("SEND")}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer shadow-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Payment Send (-)</span>
            </button>
            <button
              type="button"
              onClick={() => openVoucherPopup("RECEIVED")}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-white bg-[#2e7d32] hover:bg-[#1b5e20] rounded-lg cursor-pointer shadow-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Payment Received (+)</span>
            </button>
            <button
              type="button"
              onClick={handleExportBalanceSheetExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-[#063b2b] bg-[#e8f5ee] hover:bg-[#d3eedb] border border-[#a3d8b5] rounded-lg cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Excel</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveSubView("tally")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                activeSubView === "tally"
                  ? "bg-[#063b2b] text-white border-[#063b2b]"
                  : "bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>1. Bank &amp; Software Entry Match ({bankDaybookRows.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubView("balance-sheet")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                activeSubView === "balance-sheet"
                  ? "bg-[#0b6e4f] text-white border-[#063b2b]"
                  : "bg-emerald-50 text-[#065f46] border-emerald-300 hover:bg-emerald-100"
              }`}
            >
              <Scale className="h-3.5 w-3.5" />
              <span>2. Tally Balance Sheet</span>
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Date, Bank, Tender, Amount..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
        </div>
      </div>

      {/* Tally Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
          <div className="text-[10px] font-bold uppercase text-slate-500">
            Bank Opening
          </div>
          <div className="text-sm font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {formatCurrency(bankSummary.openingBalance)}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-[#e8f5ee] p-3 shadow-2xs">
          <div className="text-[10px] font-bold uppercase text-[#065f46]">
            Bank Credit (+)
          </div>
          <div className="text-sm font-extrabold text-[#065f46] mt-0.5 tabular-nums">
            +{formatCurrency(bankSummary.totalIn)}
          </div>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 shadow-2xs">
          <div className="text-[10px] font-bold uppercase text-rose-700">
            Bank Debit (-)
          </div>
          <div className="text-sm font-extrabold text-rose-800 mt-0.5 tabular-nums">
            -{formatCurrency(bankSummary.totalOut)}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-400 bg-emerald-100/80 p-3 shadow-2xs">
          <div className="text-[10px] font-bold uppercase text-[#063b2b]">
            Bank Closing Balance
          </div>
          <div
            className={`text-sm font-extrabold mt-0.5 tabular-nums ${
              bankSummary.closingBalance >= 0 ? "text-[#063b2b]" : "text-rose-700"
            }`}
          >
            {formatCurrency(bankSummary.closingBalance)}
          </div>
        </div>
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 shadow-2xs">
          <div className="text-[10px] font-bold uppercase text-indigo-800">
            Matched Entries
          </div>
          <div className="text-sm font-extrabold text-indigo-950 mt-0.5 tabular-nums">
            {bankSummary.matchedCount} / {bankDaybookRows.length} Bank
          </div>
        </div>
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 shadow-2xs">
          <div className="text-[10px] font-bold uppercase text-amber-800">
            Software Pending Match
          </div>
          <div className="text-sm font-extrabold text-amber-950 mt-0.5 tabular-nums">
            {unmatchedSoftwareEntries.length} Entry(s)
          </div>
        </div>
      </div>

      {activeSubView === "tally" ? (
        <div className="space-y-5">
          {/* Table 1: Chronological Tally Daybook (Running Balance & Software Match) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                Tally Bank Daybook — Date-wise Running Balance &amp; Software Entry Matching
              </span>
              <span className="text-[11px] font-semibold text-slate-600">
                Paisa kab aaya / kab gaya + Bank vs Software match
              </span>
            </div>

            <div className="ledger-table-wrap">
              <div className="overflow-x-auto">
                <table className="ledger-table">
                  <thead>
                    <tr className="ledger-num-row">
                      <th className="w-12 text-center">S.No</th>
                      <th>1</th>
                      <th>2</th>
                      <th>3</th>
                      <th className="text-right">4</th>
                      <th className="text-right">5</th>
                      <th className="text-right">6</th>
                      <th>7</th>
                      <th className="text-center">8</th>
                    </tr>
                    <tr className="ledger-head-row">
                      <th className="text-center">SN</th>
                      <th>Date</th>
                      <th>Bank &amp; Firm</th>
                      <th>Particulars / Remark</th>
                      <th className="text-right">Payment Send (-)</th>
                      <th className="text-right">Payment Received (+)</th>
                      <th className="text-right">Running Balance</th>
                      <th>Matched Software Entry</th>
                      <th className="text-center">Match / Verify</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="ledger-total-row">
                      <td className="text-center">OPEN</td>
                      <td>{fromDate ? formatDate(fromDate) : "Start"}</td>
                      <td>
                        {effectiveBankId === "ALL"
                          ? `${activeAccounts.length} Bank(s)`
                          : accountById[effectiveBankId]?.bankName || "-"}
                      </td>
                      <td>
                        Opening Balance Brought Forward
                        {bankSummary.priorCount > 0
                          ? ` (${bankSummary.priorCount} prior entries)`
                          : ""}
                      </td>
                      <td className="text-right">—</td>
                      <td className="text-right">—</td>
                      <td className="text-right whitespace-nowrap text-[#063b2b] font-extrabold">
                        {formatCurrency(bankSummary.openingBalance)}
                      </td>
                      <td colSpan={2} className="text-xs font-semibold text-slate-700">
                        Closing Balance: {formatCurrency(bankSummary.closingBalance)}
                      </td>
                    </tr>
                    {visibleBankRows.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="p-6 text-center text-xs text-slate-500">
                          Is selection me koi bank entry nahi hai. Upar <strong className="text-rose-700">+ Payment Send (-)</strong> ya <strong className="text-[#065f46]">+ Payment Received (+)</strong> se entry karein.
                        </td>
                      </tr>
                    ) : (
                      visibleBankRows.map((r, idx) => {
                        const isVerified = r.verifyStatus === "Verify";
                        return (
                          <tr key={`${r.accountId}_${r.id}`}>
                            <td className="text-center font-semibold text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="whitespace-nowrap font-medium text-slate-800">
                              {formatDate(r.date)}
                            </td>
                            <td className="min-w-[160px]">
                              <div className="font-bold text-slate-900">
                                {r.bankLabel}
                              </div>
                              <div className="text-[10.5px] text-slate-500">
                                {r.firmName}
                              </div>
                            </td>
                            <td className="min-w-[180px] text-slate-800">
                              {r.remark || <span className="text-slate-400">—</span>}
                            </td>
                            <td className="text-right whitespace-nowrap font-bold text-rose-700">
                              {r.paymentSend > 0 ? `-${formatCurrency(r.paymentSend)}` : "—"}
                            </td>
                            <td className="text-right whitespace-nowrap font-bold text-[#065f46]">
                              {r.paymentReceived > 0
                                ? `+${formatCurrency(r.paymentReceived)}`
                                : "—"}
                            </td>
                            <td
                              className={`text-right whitespace-nowrap font-extrabold ${
                                r.runningBalance >= 0 ? "text-slate-900" : "text-rose-700"
                              }`}
                            >
                              {formatCurrency(r.runningBalance)}
                            </td>
                            <td className="min-w-[220px]">
                              {r.isMatched ? (
                                <div className="space-y-0.5">
                                  <div className="inline-flex items-center gap-1 text-[11px] font-bold text-[#065f46]">
                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                    <span>{r.linkedSoftwareLabel}</span>
                                  </div>
                                  <div className="text-[10.5px] text-slate-600">
                                    Sw Amt: {formatCurrency(r.linkedSoftwareAmount)}
                                    {Math.abs(r.matchDiff) > 0.01 && (
                                      <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                                        Diff: {formatCurrency(r.matchDiff)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10.5px] font-semibold">
                                  <AlertCircle className="h-3 w-3" />
                                  Unmatched
                                </span>
                              )}
                            </td>
                            <td className="text-center whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                {r.isMatched ? (
                                  <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => handleUnlinkEntry(r)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 hover:bg-rose-100 text-slate-700 hover:text-rose-800 text-[10.5px] font-bold cursor-pointer"
                                    title="Unlink Software Entry"
                                  >
                                    <Unlink className="h-3 w-3" />
                                    <span>Unlink</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMatchingBankRow(r);
                                      setMatchSearch("");
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0b6e4f] hover:bg-[#08523b] text-white text-[10.5px] font-bold cursor-pointer"
                                  >
                                    <Link2 className="h-3 w-3" />
                                    <span>Match</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleToggleVerify(r)}
                                  className={`px-2 py-1 rounded text-[10.5px] font-bold cursor-pointer ${
                                    isVerified
                                      ? "bg-[#8cc63f] text-slate-950"
                                      : "bg-red-600 text-white"
                                  }`}
                                >
                                  {r.verifyStatus}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                    <tr className="ledger-total-row">
                      <td className="text-center">CLOSING</td>
                      <td colSpan={3}>Total Period Movement &amp; Closing Bank Balance</td>
                      <td className="text-right whitespace-nowrap text-rose-800">
                        -{formatCurrency(bankSummary.totalOut)}
                      </td>
                      <td className="text-right whitespace-nowrap text-[#065f46]">
                        +{formatCurrency(bankSummary.totalIn)}
                      </td>
                      <td className="text-right whitespace-nowrap text-[#063b2b] font-extrabold">
                        {formatCurrency(bankSummary.closingBalance)}
                      </td>
                      <td colSpan={2} className="text-center">
                        Matched: {bankSummary.matchedCount} | Unmatched: {bankSummary.unmatchedCount}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Table 2: Software Entries Pending Bank Match */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                Software Entries Pending Bank Match ({visibleUnmatchedSoftware.length})
              </span>
              <span className="text-[11px] font-semibold text-slate-600">
                Billing Receipts, Salaries, PF, ESIC, GST, T&amp;T aur EMD jo abhi bank entry se match nahi hue hain
              </span>
            </div>

            <div className="ledger-table-wrap">
              <div className="overflow-x-auto">
                <table className="ledger-table">
                  <thead>
                    <tr className="ledger-num-row">
                      <th className="w-12 text-center">S.No</th>
                      <th>1</th>
                      <th>2</th>
                      <th>3</th>
                      <th>4</th>
                      <th className="text-right">5</th>
                      <th className="text-right">6</th>
                      <th className="text-center">7</th>
                    </tr>
                    <tr className="ledger-head-row">
                      <th className="text-center">SN</th>
                      <th>Date</th>
                      <th>Firm</th>
                      <th>Category</th>
                      <th>Software Particular (Tender / Month)</th>
                      <th className="text-right">Outflow / Expense (-)</th>
                      <th className="text-right">Inflow / Receipt (+)</th>
                      <th className="text-center">Post to Bank</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleUnmatchedSoftware.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="p-6 text-center text-xs text-slate-500">
                          Sabhi software entries bank se match ho chuki hain (ya is filter me koi pending entry nahi hai).
                        </td>
                      </tr>
                    ) : (
                      visibleUnmatchedSoftware.map((it, idx) => (
                        <tr key={it.key}>
                          <td className="text-center font-semibold text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="whitespace-nowrap">
                            {it.date ? formatDate(it.date) : "—"}
                          </td>
                          <td className="font-semibold text-slate-800">
                            {it.firmName || "—"}
                          </td>
                          <td>
                            <span
                              className={`inline-flex px-2 py-0.5 rounded text-[10.5px] font-bold border ${
                                it.kind === "INFLOW"
                                  ? "bg-emerald-50 text-[#065f46] border-emerald-200"
                                  : "bg-rose-50 text-rose-800 border-rose-200"
                              }`}
                            >
                              {it.category}
                            </span>
                          </td>
                          <td>
                            <div className="font-semibold text-slate-900">
                              {it.label}
                            </div>
                            {it.particulars && (
                              <div className="text-[10.5px] text-slate-500">
                                {it.particulars}
                              </div>
                            )}
                          </td>
                          <td className="text-right whitespace-nowrap font-bold text-rose-700">
                            {it.kind === "OUTFLOW"
                              ? `-${formatCurrency(it.amount)}`
                              : "—"}
                          </td>
                          <td className="text-right whitespace-nowrap font-bold text-[#065f46]">
                            {it.kind === "INFLOW"
                              ? `+${formatCurrency(it.amount)}`
                              : "—"}
                          </td>
                          <td className="text-center whitespace-nowrap">
                            <button
                              type="button"
                              disabled={scopedAccounts.length === 0}
                              onClick={() => openVoucherPopup("SEND", it)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#063b2b] hover:bg-[#0b6e4f] text-white text-[10.5px] font-bold cursor-pointer disabled:opacity-40"
                            >
                              <Plus className="h-3 w-3" />
                              <span>Post in Bank</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Section 2: Tally Balance Sheet (Balanced Sources vs Application) */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
              Tally Balance Sheet — Liabilities / Funds vs Assets / Expenditure
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                Math.abs(balanceSheetData.diff) < 0.05
                  ? "bg-emerald-50 text-[#065f46] border-emerald-300"
                  : "bg-rose-50 text-rose-800 border-rose-300"
              }`}
            >
              {Math.abs(balanceSheetData.diff) < 0.05
                ? "✓ Balance Sheet Tallied (Left = Right)"
                : `Difference: ${formatCurrency(balanceSheetData.diff)}`}
            </span>
          </div>

          <div className="ledger-table-wrap">
            <div className="overflow-x-auto">
              <table className="ledger-table">
                <thead>
                  <tr className="ledger-num-row">
                    <th>1</th>
                    <th className="text-right">2</th>
                    <th>3</th>
                    <th className="text-right">4</th>
                  </tr>
                  <tr className="ledger-head-row">
                    <th>Liabilities / Capital &amp; Receipts</th>
                    <th className="text-right">Amount (₹)</th>
                    <th>Assets / Bank Balances &amp; Payments</th>
                    <th className="text-right">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({
                    length: Math.max(
                      balanceSheetData.leftRows.length,
                      balanceSheetData.rightRows.length
                    ),
                  }).map((_, idx) => {
                    const left = balanceSheetData.leftRows[idx] || null;
                    const right = balanceSheetData.rightRows[idx] || null;
                    return (
                      <tr key={idx}>
                        <td>
                          {left ? (
                            <div>
                              <span className="text-[10px] font-bold uppercase text-slate-500 block">
                                {left.group}
                              </span>
                              <span className="font-semibold text-slate-900">
                                {left.label}
                              </span>
                            </div>
                          ) : null}
                        </td>
                        <td className="text-right whitespace-nowrap font-bold text-slate-900">
                          {left ? formatCurrency(left.amount) : ""}
                        </td>
                        <td>
                          {right ? (
                            <div>
                              <span className="text-[10px] font-bold uppercase text-slate-500 block">
                                {right.group}
                              </span>
                              <span className="font-semibold text-slate-900">
                                {right.label}
                              </span>
                            </div>
                          ) : null}
                        </td>
                        <td className="text-right whitespace-nowrap font-bold text-slate-900">
                          {right ? formatCurrency(right.amount) : ""}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="ledger-total-row">
                    <td className="font-extrabold">TOTAL LIABILITIES &amp; FUNDS</td>
                    <td className="text-right whitespace-nowrap font-extrabold text-[#063b2b]">
                      {formatCurrency(balanceSheetData.leftTotal)}
                    </td>
                    <td className="font-extrabold">TOTAL ASSETS &amp; PAYMENTS</td>
                    <td className="text-right whitespace-nowrap font-extrabold text-[#063b2b]">
                      {formatCurrency(balanceSheetData.rightTotal)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Software P&L + Sundry Debtors Snapshot */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl border border-emerald-200 bg-white p-3.5 shadow-2xs">
              <div className="text-[10.5px] font-bold uppercase text-[#065f46]">
                Software Total Receipts (+)
              </div>
              <div className="text-base font-extrabold text-[#065f46] mt-1 tabular-nums">
                {formatCurrency(balanceSheetData.swTotalIn)}
              </div>
            </div>
            <div className="rounded-xl border border-rose-200 bg-white p-3.5 shadow-2xs">
              <div className="text-[10.5px] font-bold uppercase text-rose-700">
                Software Total Expenses (-)
              </div>
              <div className="text-base font-extrabold text-rose-800 mt-1 tabular-nums">
                {formatCurrency(balanceSheetData.swTotalOut)}
              </div>
            </div>
            <div className="rounded-xl border border-indigo-200 bg-white p-3.5 shadow-2xs">
              <div className="text-[10.5px] font-bold uppercase text-indigo-800">
                Net Software Surplus
              </div>
              <div
                className={`text-base font-extrabold mt-1 tabular-nums ${
                  balanceSheetData.swNetSurplus >= 0 ? "text-[#065f46]" : "text-rose-700"
                }`}
              >
                {formatCurrency(balanceSheetData.swNetSurplus)}
              </div>
            </div>
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 shadow-2xs">
              <div className="text-[10.5px] font-bold uppercase text-amber-800">
                Pending Bill Receivables
              </div>
              <div className="text-base font-extrabold text-amber-950 mt-1 tabular-nums">
                {formatCurrency(pendingReceivablesTotal)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Match Bank Entry with Software Entry */}
      <Modal
        isOpen={Boolean(matchingBankRow)}
        onClose={() => setMatchingBankRow(null)}
        size="xl"
        title="Match Bank Entry with Software Entry"
        subtitle={
          matchingBankRow
            ? `${matchingBankRow.bankLabel} • Date: ${formatDate(matchingBankRow.date)} • ${
                matchingBankRow.kind === "OUTFLOW" ? "Payment Send (-)" : "Payment Received (+)"
              }: ${formatCurrency(matchingBankRow.amount)}`
            : ""
        }
      >
        <div className="space-y-3 text-xs">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={matchSearch}
              onChange={(e) => setMatchSearch(e.target.value)}
              placeholder="Search Tender ID, Category, Month, Firm, Amount..."
              className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>

          <div className="max-h-80 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-200">
            {matchCandidates.length === 0 ? (
              <div className="p-6 text-center text-slate-500">
                Koi matching unlinked software entry nahi mili.
              </div>
            ) : (
              matchCandidates.map((cand) => {
                const isExact =
                  matchingBankRow &&
                  Math.abs(cand.amount - matchingBankRow.amount) <= 0.01;
                return (
                  <div
                    key={cand.key}
                    className={`p-2.5 flex items-center justify-between gap-3 ${
                      isExact ? "bg-emerald-50/70" : "bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-slate-900">
                          {cand.label}
                        </span>
                        {isExact && (
                          <span className="px-1.5 py-0.5 rounded bg-[#dcfce7] text-[#065f46] text-[10px] font-extrabold">
                            Exact Match
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {cand.firmName} • {cand.date ? formatDate(cand.date) : "No date"} •{" "}
                        {cand.particulars}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-extrabold text-slate-900 tabular-nums">
                        {formatCurrency(cand.amount)}
                      </span>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleLinkCandidate(cand)}
                        className="px-3 py-1.5 rounded-lg bg-[#0b6e4f] hover:bg-[#08523b] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                      >
                        Link &amp; Verify
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Modal>

      {/* Modal: Tally Voucher Entry (Payment Send / Received + Optional Software Match) */}
      <Modal
        isOpen={voucherModalOpen}
        onClose={() => setVoucherModalOpen(false)}
        size="md"
        title={
          voucherMode === "SEND"
            ? "Tally Entry — Payment Send (-)"
            : "Tally Entry — Payment Received (+)"
        }
        subtitle="Bank account select karke entry save karein aur software entry se link karein"
      >
        <form onSubmit={handleSaveVoucher} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Bank Account *
            </label>
            <select
              required
              value={voucherAccountId}
              onChange={(e) => setVoucherAccountId(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            >
              <option value="">-- Select Bank Account --</option>
              {scopedAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.bankName} ({acc.accountNumber}) — {acc.firmName}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Entry Type
              </label>
              <div className="flex gap-1.5">
                {[
                  { key: "SEND", label: "Payment Send (-)" },
                  { key: "RECEIVED", label: "Payment Received (+)" },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setVoucherMode(opt.key)}
                    className={`flex-1 py-1.5 px-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                      voucherMode === opt.key
                        ? opt.key === "SEND"
                          ? "bg-rose-700 text-white border-rose-800"
                          : "bg-[#2e7d32] text-white border-[#1b5e20]"
                        : "bg-slate-50 text-slate-700 border-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Date *
              </label>
              <input
                type="date"
                required
                value={voucherDate}
                onChange={(e) => setVoucherDate(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Amount (₹) *
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={voucherAmount}
                onChange={(e) => setVoucherAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-right font-bold focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Verify Status
              </label>
              <select
                value={voucherVerify}
                onChange={(e) => setVoucherVerify(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              >
                <option value="Verify">Verify</option>
                <option value="Not Verify">Not Verify</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Match Software Entry (Optional)
            </label>
            <select
              value={voucherSoftwareKey}
              onChange={(e) => {
                const key = e.target.value;
                setVoucherSoftwareKey(key);
                const sw = softwareEntries.find((s) => s.key === key);
                if (sw) {
                  if (!voucherAmount) setVoucherAmount(String(sw.amount));
                  if (!voucherRemark) {
                    setVoucherRemark(
                      `${sw.label}${sw.particulars ? ` — ${sw.particulars}` : ""}`
                    );
                  }
                }
              }}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            >
              <option value="">-- Direct Bank Entry (No Software Link) --</option>
              {unmatchedSoftwareEntries
                .filter((s) =>
                  voucherMode === "SEND" ? s.kind === "OUTFLOW" : s.kind === "INFLOW"
                )
                .map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label} — {formatCurrency(s.amount)}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Particulars / Remark
            </label>
            <textarea
              rows={2}
              value={voucherRemark}
              onChange={(e) => setVoucherRemark(e.target.value)}
              placeholder="Party / Salary / Bill / Expense detail..."
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setVoucherModalOpen(false)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`px-4 py-2 text-xs font-bold text-white rounded-lg cursor-pointer disabled:opacity-50 ${
                voucherMode === "SEND"
                  ? "bg-rose-700 hover:bg-rose-800"
                  : "bg-[#2e7d32] hover:bg-[#1b5e20]"
              }`}
            >
              {submitting ? "Saving..." : "Save Tally Entry"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

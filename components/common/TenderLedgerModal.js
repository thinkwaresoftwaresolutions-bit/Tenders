"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Download,
  Printer,
  TrendingUp,
  TrendingDown,
  Wallet,
  Receipt,
  ShieldCheck,
} from "lucide-react";
import { Modal } from "@/components/common/Modal";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { getTenderById } from "@/services/tenderService";
import { getBillingRecordsForTender } from "@/services/billingService";
import {
  getBillReportsForTender,
  sanitizeOtherItems,
} from "@/services/billReportService";
import { getEmdRecordsForTender } from "@/services/emdService";
import { exportRowsToExcel } from "@/utils/excelExport";
import { formatCurrency, formatDate, formatMonthLabel } from "@/utils/formatters";
import { useToast } from "@/contexts/ToastContext";

function toNum(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function escapeHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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

export function TenderLedgerButton({ onClick, label = "Ledger" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 transition-colors whitespace-nowrap cursor-pointer"
      title="Open Tender Money Flow Ledger"
    >
      <BookOpen className="h-3.5 w-3.5 shrink-0 text-amber-700" />
      <span>{label}</span>
    </button>
  );
}

function TenderLedgerInner({ onClose, tenderId, tenderInfo = null, bills = null }) {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState("transactions");
  const [txFilter, setTxFilter] = useState("ALL");
  const [state, setState] = useState({
    loadedId: "",
    tender: null,
    billsList: [],
    reportsList: [],
    emdList: [],
  });

  useEffect(() => {
    if (!tenderId) return;
    let active = true;

    const tasks = [
      getTenderById(tenderId),
      Array.isArray(bills)
        ? Promise.resolve(bills.filter((b) => b.tenderId === tenderId))
        : getBillingRecordsForTender(tenderId),
      getBillReportsForTender(tenderId),
      getEmdRecordsForTender(tenderId),
    ];

    Promise.all(tasks)
      .then(([tDoc, bList, rList, eList]) => {
        if (!active) return;
        setState({
          loadedId: tenderId,
          tender: tDoc || tenderInfo || null,
          billsList: bList || [],
          reportsList: rList || [],
          emdList: eList || [],
        });
      })
      .catch(() => {
        if (!active) return;
        setState({
          loadedId: tenderId,
          tender: tenderInfo || null,
          billsList: [],
          reportsList: [],
          emdList: [],
        });
      });

    return () => {
      active = false;
    };
  }, [tenderId, tenderInfo, bills]);

  const loading = Boolean(tenderId && state.loadedId !== tenderId);
  const tender = useMemo(
    () => state.tender || tenderInfo || {},
    [state.tender, tenderInfo]
  );

  const { monthRows, transactions, summary } = useMemo(() => {
    const billsByMonth = new Map();
    state.billsList.forEach((b) => {
      const mKey = b.billingMonth || "DEFAULT";
      billsByMonth.set(mKey, b);
    });

    const reportsByMonth = new Map();
    state.reportsList.forEach((r) => {
      const mKey = r.billingMonth || "DEFAULT";
      reportsByMonth.set(mKey, r);
    });

    const allMonthKeys = Array.from(
      new Set([...billsByMonth.keys(), ...reportsByMonth.keys()])
    ).sort((a, b) => a.localeCompare(b));

    const firmPct = Number(tender?.tntFirmPercent ?? 70);
    const xyzPct = Number(tender?.tntXyzPercent ?? 30);

    const mRows = [];
    const rawTx = [];

    // 1. EMD Money Flow
    const emdAmount = toNum(tender?.emdAmount);
    const emdRec = state.emdList[0] || null;
    if (emdAmount > 0 || emdRec) {
      const amt = toNum(emdRec?.emdAmount ?? emdAmount);
      if (amt > 0) {
        const payDate =
          toIsoDateOnly(tender?.submissionDate) ||
          toIsoDateOnly(tender?.fillingDate) ||
          toIsoDateOnly(tender?.tenderStartDate) ||
          toIsoDateOnly(tender?.createdAt);
        rawTx.push({
          sortKey: `${payDate || "0000-00-00"}_01`,
          date: payDate,
          monthLabel: "EMD Deposit",
          particulars: `EMD Paid / Blocked for ${tender?.uniqueId || "Tender"}`,
          subtext:
            emdRec?.status === "EMD_RECEIVED"
              ? "Refund received later"
              : "Refundable security deposit blocked in department",
          category: "Money Out (-)",
          kind: "OUTFLOW",
          billed: 0,
          deduction: 0,
          inflow: 0,
          outflow: amt,
        });
      }
      if (emdRec?.status === "EMD_RECEIVED" && toNum(emdRec.receivedAmount) > 0) {
        const recDate = toIsoDateOnly(emdRec.receivedDate);
        rawTx.push({
          sortKey: `${recDate || "9999-99-99"}_09`,
          date: recDate,
          monthLabel: "EMD Refund",
          particulars: "EMD Refund Received from Department",
          subtext: emdRec.receivedRefNumber
            ? `Ref: ${emdRec.receivedRefNumber}`
            : "EMD amount credited back",
          category: "Money In (+)",
          kind: "INFLOW",
          billed: 0,
          deduction: 0,
          inflow: toNum(emdRec.receivedAmount),
          outflow: 0,
        });
      }
    }

    // 1.5 Security Deposit Flow (if entered)
    const sdAmount = toNum(tender?.securityDepositAmount);
    if (sdAmount > 0 && tender?.securityDepositMode !== "NONE") {
      const sdDate =
        toIsoDateOnly(tender?.resultDate) ||
        toIsoDateOnly(tender?.tenderStartDate) ||
        toIsoDateOnly(tender?.createdAt);
      const sdModeLabel = tender?.securityDepositMode || "Security Deposit";
      rawTx.push({
        sortKey: `${sdDate || "0000-00-00"}_05`,
        date: sdDate,
        monthLabel: "Security Deposit",
        particulars: `Security Deposit (${sdModeLabel}) — ${tender?.uniqueId || "Tender"}`,
        subtext:
          tender?.securityDepositRemarks ||
          (toNum(tender?.securityDepositPercent) > 0
            ? `${tender.securityDepositPercent}% Security Deposit blocked`
            : "Security deposit locked in department"),
        category: "Money Out (-)",
        kind: "OUTFLOW",
        billed: 0,
        deduction: 0,
        inflow: 0,
        outflow: sdAmount,
      });
    }

    // 2. Per-Month Billing & Expense Flows
    allMonthKeys.forEach((mKey) => {
      const b = billsByMonth.get(mKey) || null;
      const rep = reportsByMonth.get(mKey) || null;
      const monthLabel =
        b?.billingMonthLabel && !/^\d{4}-\d{2}$/.test(b.billingMonthLabel)
          ? b.billingMonthLabel
          : mKey === "DEFAULT"
          ? "-"
          : formatMonthLabel(mKey);

      const billNo = b?.billNumber || rep?.bBillNo || "-";
      const billDate = b?.departmentSendDate || rep?.bBillDate || "";
      const repGrandTotal =
        toNum(rep?.bBillAmountWithoutTax) + toNum(rep?.bGst18);
      const billAmount =
        toNum(b?.billAmount) > 0 ? toNum(b?.billAmount) : repGrandTotal;

      const chequeDate = b?.lastReceivedDate || rep?.bChequeDate || "";
      const receivedCheque =
        b?.receivedAmount !== undefined && toNum(b?.receivedAmount) > 0
          ? toNum(b?.receivedAmount)
          : toNum(rep?.bReceiveCheque);

      const tds =
        b?.tdsAmount !== undefined && toNum(b?.tdsAmount) > 0
          ? toNum(b?.tdsAmount)
          : toNum(rep?.bTds);
      const gstDed =
        b?.gstDeductionAmount !== undefined && toNum(b?.gstDeductionAmount) > 0
          ? toNum(b?.gstDeductionAmount)
          : toNum(rep?.bGstDeduction);
      const difference =
        b?.differenceAmount !== undefined && toNum(b?.differenceAmount) > 0
          ? toNum(b?.differenceAmount)
          : toNum(rep?.bDifference);

      const totalDeduction = tds + gstDed + difference;
      const pendingBillBalance = billAmount - (receivedCheque + totalDeduction);

      // Investment / Expenses from Sheets A, C, D, B
      const salary =
        toNum(rep?.aPaidSalary) > 0
          ? toNum(rep?.aPaidSalary)
          : toNum(rep?.aThisMonthSalary);
      const pf = toNum(rep?.cPfAmount);
      const esic = toNum(rep?.cEsicAmount);
      const gst18 = toNum(rep?.bGst18);
      const otherItems = sanitizeOtherItems(rep?.dOtherItems);
      const otherAmt =
        otherItems.length > 0
          ? otherItems.reduce((s, it) => s + toNum(it.amount), 0)
          : toNum(rep?.dOther);
      const monthExpense = salary + pf + esic + gst18 + otherAmt;
      const netMonthProfit = receivedCheque - monthExpense;

      mRows.push({
        monthKey: mKey,
        monthLabel,
        billNo,
        billDate,
        billAmount,
        chequeDate,
        receivedCheque,
        tds,
        gstDed,
        difference,
        totalDeduction,
        pendingBillBalance,
        salary,
        pf,
        esic,
        gst18,
        otherAmt,
        monthExpense,
        netMonthProfit,
        firmShare: (netMonthProfit * firmPct) / 100,
        xyzShare: (netMonthProfit * xyzPct) / 100,
        status: b?.status || "SHEET",
      });

      const fallbackDate = `${mKey !== "DEFAULT" ? mKey : "2026-01"}-01`;

      if (billAmount > 0 || billDate || b) {
        rawTx.push({
          sortKey: `${billDate || fallbackDate}_10_${mKey}`,
          date: billDate || toIsoDateOnly(b?.createdAt),
          monthLabel,
          particulars:
            billNo && billNo !== "-"
              ? `Bill Raised / Sent (Bill #${billNo})`
              : `Billing Cycle Created (${monthLabel})`,
          subtext:
            billAmount > 0
              ? `Pending Due: ${formatCurrency(Math.max(0, pendingBillBalance))}`
              : "Bill amount not entered yet — fill Bill Amount in Billing",
          category: "Bill Raised",
          kind: "BILL",
          billed: billAmount,
          deduction: 0,
          inflow: 0,
          outflow: 0,
        });
      }

      if (receivedCheque > 0) {
        rawTx.push({
          sortKey: `${chequeDate || fallbackDate}_20_${mKey}`,
          date: chequeDate,
          monthLabel,
          particulars: `Cheque / Payment Received${
            billNo && billNo !== "-" ? ` (Bill #${billNo})` : ""
          }`,
          subtext: b?.paymentRefNumber
            ? `Ref: ${b.paymentRefNumber}`
            : "Amount credited to account",
          category: "Money In (+)",
          kind: "INFLOW",
          billed: 0,
          deduction: 0,
          inflow: receivedCheque,
          outflow: 0,
        });
      }

      if (totalDeduction > 0) {
        const parts = [];
        if (tds > 0) parts.push(`TDS: ${formatCurrency(tds)}`);
        if (gstDed > 0) parts.push(`GST: ${formatCurrency(gstDed)}`);
        if (difference > 0) parts.push(`Diff: ${formatCurrency(difference)}`);
        rawTx.push({
          sortKey: `${chequeDate || fallbackDate}_25_${mKey}`,
          date: chequeDate,
          monthLabel,
          particulars: "Department Deductions",
          subtext: parts.join(" • "),
          category: "Deduction",
          kind: "DEDUCTION",
          billed: 0,
          deduction: totalDeduction,
          inflow: 0,
          outflow: 0,
        });
      }

      if (salary > 0) {
        rawTx.push({
          sortKey: `${fallbackDate}_30_${mKey}`,
          date: "",
          monthLabel,
          particulars: `Staff Salary Paid (${monthLabel})`,
          subtext: "From Sheet A (Attendance & Salary)",
          category: "Money Out (-)",
          kind: "OUTFLOW",
          billed: 0,
          deduction: 0,
          inflow: 0,
          outflow: salary,
        });
      }

      if (pf > 0) {
        rawTx.push({
          sortKey: `${fallbackDate}_31_${mKey}`,
          date: "",
          monthLabel,
          particulars: `PF Contribution Paid (${monthLabel})`,
          subtext: "From Sheet C (PF & ESIC)",
          category: "Money Out (-)",
          kind: "OUTFLOW",
          billed: 0,
          deduction: 0,
          inflow: 0,
          outflow: pf,
        });
      }

      if (esic > 0) {
        rawTx.push({
          sortKey: `${fallbackDate}_32_${mKey}`,
          date: "",
          monthLabel,
          particulars: `ESIC Contribution Paid (${monthLabel})`,
          subtext: "From Sheet C (PF & ESIC)",
          category: "Money Out (-)",
          kind: "OUTFLOW",
          billed: 0,
          deduction: 0,
          inflow: 0,
          outflow: esic,
        });
      }

      if (gst18 > 0) {
        rawTx.push({
          sortKey: `${billDate || fallbackDate}_33_${mKey}`,
          date: billDate,
          monthLabel,
          particulars: `GST 18% Tax Liability (${monthLabel})`,
          subtext: "From Sheet B (Bill & Cheque Details)",
          category: "Money Out (-)",
          kind: "OUTFLOW",
          billed: 0,
          deduction: 0,
          inflow: 0,
          outflow: gst18,
        });
      }

      if (otherItems.length > 0) {
        otherItems.forEach((it, idx) => {
          if (toNum(it.amount) <= 0) return;
          rawTx.push({
            sortKey: `${fallbackDate}_34_${mKey}_${idx}`,
            date: "",
            monthLabel,
            particulars: `Other Expense: ${it.name} (${monthLabel})`,
            subtext: "From Sheet D (T & T Expenses)",
            category: "Money Out (-)",
            kind: "OUTFLOW",
            billed: 0,
            deduction: 0,
            inflow: 0,
            outflow: toNum(it.amount),
          });
        });
      } else if (otherAmt > 0) {
        rawTx.push({
          sortKey: `${fallbackDate}_34_${mKey}`,
          date: "",
          monthLabel,
          particulars: `Other Expenses (${monthLabel})`,
          subtext: "From Sheet D (T & T Expenses)",
          category: "Money Out (-)",
          kind: "OUTFLOW",
          billed: 0,
          deduction: 0,
          inflow: 0,
          outflow: otherAmt,
        });
      }
    });

    rawTx.sort((a, b) => a.sortKey.localeCompare(b.sortKey));

    let runningCash = 0;
    const txWithBalance = rawTx.map((tx, idx) => {
      runningCash += tx.inflow - tx.outflow;
      return {
        ...tx,
        sn: idx + 1,
        runningCash,
      };
    });

    const totals = mRows.reduce(
      (acc, r) => {
        acc.totalBilled += r.billAmount;
        acc.totalReceived += r.receivedCheque;
        acc.totalDeduction += r.totalDeduction;
        acc.totalPending += r.pendingBillBalance;
        acc.totalExpenses += r.monthExpense;
        acc.totalProfit += r.netMonthProfit;
        return acc;
      },
      {
        totalBilled: 0,
        totalReceived: 0,
        totalDeduction: 0,
        totalPending: 0,
        totalExpenses: 0,
        totalProfit: 0,
      }
    );

    const emdRefund =
      emdRec?.status === "EMD_RECEIVED" ? toNum(emdRec.receivedAmount) : 0;
    const totalInflow = totals.totalReceived + emdRefund;
    const totalOutflow = totals.totalExpenses + toNum(emdRec?.emdAmount ?? emdAmount);
    const netCashFlow = totalInflow - totalOutflow;

    return {
      monthRows: mRows,
      transactions: txWithBalance,
      summary: {
        ...totals,
        emdAmount: toNum(emdRec?.emdAmount ?? emdAmount),
        emdRefund,
        emdStatus: emdRec?.status || "-",
        totalInflow,
        totalOutflow,
        netCashFlow,
        firmPct,
        xyzPct,
        firmShare: (totals.totalProfit * firmPct) / 100,
        xyzShare: (totals.totalProfit * xyzPct) / 100,
      },
    };
  }, [state.billsList, state.reportsList, state.emdList, tender]);

  const handleExportExcel = () => {
    if (activeTab === "transactions") {
      if (transactions.length === 0) {
        toast.error("No money flow entries to export.");
        return;
      }
      exportRowsToExcel(
        transactions.map((tx) => ({
          "S.No": tx.sn,
          Date: tx.date ? formatDate(tx.date) : "-",
          "Month / Stage": tx.monthLabel,
          "What Happened": tx.particulars,
          Details: tx.subtext || "-",
          Type: tx.category,
          "Bill Amount (₹)": tx.billed,
          "Deductions (₹)": tx.deduction,
          "Money In / Received (+₹)": tx.inflow,
          "Money Out / Paid (-₹)": tx.outflow,
          "Net Cash Balance (₹)": tx.runningCash,
        })),
        `ledger-transactions-${tender?.uniqueId || "tender"}.xlsx`,
        "Money Flow Ledger"
      );
    } else {
      if (monthRows.length === 0) {
        toast.error("No monthly records to export.");
        return;
      }
      exportRowsToExcel(
        monthRows.map((r, i) => ({
          "S.No": i + 1,
          Month: r.monthLabel,
          "Bill No.": r.billNo,
          "Bill Send Amt (₹)": r.billAmount,
          "Received Cheque (₹)": r.receivedCheque,
          "TDS (₹)": r.tds,
          "GST Ded (₹)": r.gstDed,
          "Difference (₹)": r.difference,
          "Pending Balance (₹)": r.pendingBillBalance,
          "Expenses (₹)": r.monthExpense,
          "Net Profit (₹)": r.netMonthProfit,
          [`Firm (${summary.firmPct}%)`]: r.firmShare,
          [`XYZ (${summary.xyzPct}%)`]: r.xyzShare,
        })),
        `ledger-monthly-${tender?.uniqueId || "tender"}.xlsx`,
        "Month Summary"
      );
    }
    toast.success("Tender ledger exported to Excel.");
  };

  const handlePrint = () => {
    if (typeof window === "undefined") return;
    const rowsHtml = transactions
      .map(
        (tx) => `<tr>
          <td>${tx.sn}</td>
          <td>${escapeHtml(tx.date ? formatDate(tx.date) : "-")}</td>
          <td>${escapeHtml(tx.monthLabel)}</td>
          <td>${escapeHtml(tx.particulars)}</td>
          <td>${escapeHtml(tx.category)}</td>
          <td style="text-align:right">${tx.billed ? formatCurrency(tx.billed) : "-"}</td>
          <td style="text-align:right">${tx.deduction ? formatCurrency(tx.deduction) : "-"}</td>
          <td style="text-align:right;color:#065f46;font-weight:bold">${
            tx.inflow ? `+${formatCurrency(tx.inflow)}` : "-"
          }</td>
          <td style="text-align:right;color:#9f1239;font-weight:bold">${
            tx.outflow ? `-${formatCurrency(tx.outflow)}` : "-"
          }</td>
          <td style="text-align:right;font-weight:bold">${formatCurrency(tx.runningCash)}</td>
        </tr>`
      )
      .join("");

    const win = window.open("", "_blank", "width=1100,height=740");
    if (!win) {
      window.print();
      return;
    }
    win.document.write(`<!DOCTYPE html>
      <html>
        <head>
          <title>Money Flow Ledger - ${escapeHtml(tender?.uniqueId)}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 20px; color: #0f172a; font-size: 12px; }
            h2 { margin: 0 0 6px; color: #063b2b; }
            .meta { color: #475569; margin-bottom: 14px; }
            table { width: 100%; border-collapse: collapse; margin-top: 10px; }
            th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; font-size: 11px; }
            th { background: #e2e8f0; font-weight: bold; }
          </style>
        </head>
        <body>
          <h2>Money Flow Ledger — ${escapeHtml(tender?.uniqueId || "")}</h2>
          <div class="meta">
            Tender No: <strong>${escapeHtml(tender?.tenderNumber || "-")}</strong> •
            Firm: <strong>${escapeHtml(tender?.firmName || "-")}</strong> •
            Total Billed: <strong>${formatCurrency(summary.totalBilled)}</strong> •
            Total Received: <strong>${formatCurrency(summary.totalReceived)}</strong> •
            Total Expenses: <strong>${formatCurrency(summary.totalExpenses)}</strong> •
            Net Cash Flow: <strong>${formatCurrency(summary.netCashFlow)}</strong>
          </div>
          <table>
            <thead>
              <tr>
                <th>SN</th><th>Date</th><th>Month / Stage</th><th>What Happened</th><th>Type</th>
                <th>Bill Amount</th><th>Deduction</th><th>Money In (+)</th><th>Money Out (-)</th><th>Net Balance</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </body>
      </html>`);
    win.document.close();
    win.focus();
    win.print();
  };

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      size="2xl"
      title={`Tender Money Flow Ledger — ${tender?.uniqueId || ""}`}
      subtitle={`Tender No: ${tender?.tenderNumber || "-"} • Firm: ${
        tender?.firmName || "-"
      } • Dept: ${tender?.departmentName || "-"}`}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0b6e4f] hover:bg-[#08523b] text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Ledger
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Close
          </button>
        </div>
      }
    >
      {loading ? (
        <LoadingSpinner label="Loading tender money flow..." />
      ) : (
        <div className="space-y-4">
          {/* Financial Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase text-slate-500">
                <Receipt className="h-3.5 w-3.5 text-slate-600" />
                <span>Total Billed</span>
              </div>
              <div className="text-sm font-bold text-slate-900 mt-1">
                {formatCurrency(summary.totalBilled)}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Val: {formatCurrency(tender?.tenderValue)}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/70">
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase text-[#065f46]">
                <TrendingUp className="h-3.5 w-3.5 text-[#0b6e4f]" />
                <span>Money In (Aaya)</span>
              </div>
              <div className="text-sm font-bold text-[#065f46] mt-1">
                {formatCurrency(summary.totalInflow)}
              </div>
              <div className="text-[10px] text-emerald-700 mt-0.5">
                Cheque: {formatCurrency(summary.totalReceived)} • Ded: {formatCurrency(summary.totalDeduction)}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/70">
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase text-amber-800">
                <Wallet className="h-3.5 w-3.5 text-amber-700" />
                <span>Pending Due</span>
              </div>
              <div className="text-sm font-bold text-amber-900 mt-1">
                {formatCurrency(summary.totalPending)}
              </div>
              <div className="text-[10px] text-amber-700 mt-0.5">
                Billed − Received − Ded
              </div>
            </div>

            <div className="p-3 rounded-xl border border-rose-200 bg-rose-50/60">
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase text-rose-800">
                <TrendingDown className="h-3.5 w-3.5 text-rose-700" />
                <span>Money Out (Gaya)</span>
              </div>
              <div className="text-sm font-bold text-rose-900 mt-1">
                {formatCurrency(summary.totalOutflow)}
              </div>
              <div className="text-[10px] text-rose-700 mt-0.5">
                Exp: {formatCurrency(summary.totalExpenses)} • EMD: {formatCurrency(summary.emdAmount)}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase text-slate-600">
                <ShieldCheck className="h-3.5 w-3.5 text-[#0b6e4f]" />
                <span>EMD Blocked</span>
              </div>
              <div className="text-sm font-bold text-slate-900 mt-1">
                {formatCurrency(summary.emdAmount)}
              </div>
              <div className="text-[10px] text-slate-600 mt-0.5">
                Refunded: {formatCurrency(summary.emdRefund)}
              </div>
            </div>

            <div
              className={`p-3 rounded-xl border ${
                summary.netCashFlow >= 0
                  ? "border-emerald-300 bg-[#dcfce7]"
                  : "border-rose-300 bg-rose-50"
              }`}
            >
              <div className="text-[10.5px] font-bold uppercase text-slate-700">
                Net Cash Position
              </div>
              <div
                className={`text-sm font-extrabold mt-1 ${
                  summary.netCashFlow >= 0 ? "text-[#065f46]" : "text-rose-800"
                }`}
              >
                {summary.netCashFlow >= 0 ? "+" : ""}
                {formatCurrency(summary.netCashFlow)}
              </div>
              <div className="text-[10px] text-slate-700 mt-0.5">
                {summary.netCashFlow >= 0 ? "Surplus (In > Out)" : "Invested (Out > In)"}
              </div>
            </div>
          </div>

          {/* Easy-to-Read Formula Legend & Quick Filter */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-3 text-slate-600">
              <span>
                <strong className="text-[#065f46]">Money In (+):</strong> Paisa aaya (Cheque + EMD Refund)
              </span>
              <span className="text-slate-300">|</span>
              <span>
                <strong className="text-rose-700">Money Out (-):</strong> Paisa gaya (EMD + Salary + PF + ESIC + GST + Other)
              </span>
              <span className="text-slate-300">|</span>
              <span>
                <strong className="text-slate-900">Net Balance:</strong> Har entry ke baad total cash position
              </span>
            </div>
          </div>

          {/* Sub Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab("transactions")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === "transactions"
                    ? "bg-[#0b6e4f] text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Money Flow Ledger ({transactions.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("monthly")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === "monthly"
                    ? "bg-[#0b6e4f] text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Month-wise Summary ({monthRows.length})
              </button>
              {activeTab === "transactions" && transactions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 ml-1 pl-2 border-l border-slate-200">
                  {[
                    { key: "ALL", label: "All" },
                    { key: "INFLOW", label: "Money In (+)" },
                    { key: "OUTFLOW", label: "Money Out (-)" },
                    { key: "BILL", label: "Bills" },
                  ].map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setTxFilter(f.key)}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        txFilter === f.key
                          ? "bg-amber-100 text-amber-950 border border-amber-300"
                          : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="text-[11px] font-semibold text-slate-600">
              Share Split: Firm {summary.firmPct}% (
              <span className="text-[#065f46]">{formatCurrency(summary.firmShare)}</span>) •
              XYZ {summary.xyzPct}% (
              <span className="text-amber-800">{formatCurrency(summary.xyzShare)}</span>)
            </div>
          </div>

          {activeTab === "transactions" ? (
            transactions.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-xl bg-slate-50">
                Is tender ke liye abhi koi billing ya payment entry record nahi hui hai.
              </div>
            ) : (
              <div className="ledger-table-wrap">
                <div className="overflow-x-auto">
                  <table className="ledger-table">
                    <thead>
                      <tr className="ledger-num-row">
                        <th className="w-12">S.No</th>
                        <th>1</th>
                        <th>2</th>
                        <th>3</th>
                        <th>4</th>
                        <th className="text-right">5</th>
                        <th className="text-right">6</th>
                        <th className="text-right">7</th>
                        <th className="text-right">8</th>
                        <th className="text-right">9</th>
                      </tr>
                      <tr className="ledger-head-row">
                        <th className="text-center">SN</th>
                        <th>Date</th>
                        <th>Month / Stage</th>
                        <th>What Happened</th>
                        <th>Type</th>
                        <th className="text-right">Bill Amount</th>
                        <th className="text-right">Deductions</th>
                        <th className="text-right">Money In (+)</th>
                        <th className="text-right">Money Out (-)</th>
                        <th className="text-right">Net Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="ledger-total-row">
                        <td className="text-center">TOTAL</td>
                        <td colSpan={4}>{transactions.length} Entry(s)</td>
                        <td className="text-right whitespace-nowrap">
                          {formatCurrency(summary.totalBilled)}
                        </td>
                        <td className="text-right whitespace-nowrap">
                          {formatCurrency(summary.totalDeduction)}
                        </td>
                        <td className="text-right whitespace-nowrap text-[#065f46]">
                          +{formatCurrency(summary.totalInflow)}
                        </td>
                        <td className="text-right whitespace-nowrap text-rose-800">
                          -{formatCurrency(summary.totalOutflow)}
                        </td>
                        <td className="text-right whitespace-nowrap">
                          {summary.netCashFlow >= 0 ? "+" : ""}
                          {formatCurrency(summary.netCashFlow)}
                        </td>
                      </tr>
                      {transactions
                        .filter((tx) => txFilter === "ALL" || tx.kind === txFilter)
                        .map((tx) => (
                        <tr key={tx.sn}>
                          <td className="text-center font-semibold text-slate-500">
                            {tx.sn}
                          </td>
                          <td className="whitespace-nowrap text-slate-700">
                            {tx.date ? formatDate(tx.date) : "Pending"}
                          </td>
                          <td className="whitespace-nowrap font-medium text-slate-800">
                            {tx.monthLabel}
                          </td>
                          <td className="min-w-[220px]">
                            <div className="font-semibold text-slate-900">
                              {tx.particulars}
                            </div>
                            {tx.subtext && (
                              <div className="text-[10.5px] text-slate-500 mt-0.5">
                                {tx.subtext}
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                tx.kind === "INFLOW"
                                  ? "bg-[#dcfce7] text-[#065f46] border-emerald-300"
                                  : tx.kind === "OUTFLOW"
                                  ? "bg-rose-50 text-rose-800 border-rose-200"
                                  : tx.kind === "DEDUCTION"
                                  ? "bg-amber-50 text-amber-800 border-amber-200"
                                  : "bg-teal-50 text-teal-800 border-teal-200"
                              }`}
                            >
                              {tx.category}
                            </span>
                          </td>
                          <td className="text-right whitespace-nowrap text-slate-700">
                            {tx.kind === "BILL" ? (
                              tx.billed > 0 ? (
                                <span className="font-semibold text-slate-900">
                                  {formatCurrency(tx.billed)}
                                </span>
                              ) : (
                                <span className="text-[10.5px] font-medium text-amber-700">
                                  Not entered
                                </span>
                              )
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="text-right whitespace-nowrap text-amber-800">
                            {tx.deduction > 0 ? (
                              formatCurrency(tx.deduction)
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="text-right whitespace-nowrap font-bold text-[#065f46]">
                            {tx.inflow > 0 ? (
                              `+${formatCurrency(tx.inflow)}`
                            ) : (
                              <span className="text-slate-300 font-normal">—</span>
                            )}
                          </td>
                          <td className="text-right whitespace-nowrap font-bold text-rose-700">
                            {tx.outflow > 0 ? (
                              `-${formatCurrency(tx.outflow)}`
                            ) : (
                              <span className="text-slate-300 font-normal">—</span>
                            )}
                          </td>
                          <td
                            className={`text-right whitespace-nowrap font-bold ${
                              tx.runningCash >= 0
                                ? "bg-[#dcfce7]/50 text-[#065f46]"
                                : "bg-rose-50/70 text-rose-800"
                            }`}
                          >
                            <div>
                              {tx.runningCash >= 0 ? "+" : ""}
                              {formatCurrency(tx.runningCash)}
                            </div>
                            <div className="text-[9.5px] font-medium opacity-80">
                              {tx.runningCash >= 0 ? "Surplus" : "Invested"}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          ) : monthRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-xl bg-slate-50">
              Abhi koi monthly billing data nahi hai.
            </div>
          ) : (
            <div className="ledger-table-wrap">
              <div className="overflow-x-auto">
                <table className="ledger-table">
                  <thead>
                    <tr className="ledger-num-row">
                      <th>S.No</th>
                      <th>1</th>
                      <th>2</th>
                      <th>3</th>
                      <th>4</th>
                      <th>5</th>
                      <th>6</th>
                      <th>7</th>
                      <th>8</th>
                      <th>9</th>
                      <th>10</th>
                    </tr>
                    <tr className="ledger-head-row">
                      <th className="text-center">SN</th>
                      <th>Month</th>
                      <th>Bill No.</th>
                      <th className="text-right">Bill Send Amt</th>
                      <th className="text-right">R Cheque</th>
                      <th className="text-right">TDS + GST + Diff</th>
                      <th className="text-right">Pending Bal</th>
                      <th className="text-right">Expenses</th>
                      <th className="text-right">Net Profit</th>
                      <th className="text-right">Firm ({summary.firmPct}%)</th>
                      <th className="text-right">XYZ ({summary.xyzPct}%)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="ledger-total-row">
                      <td className="text-center">TOTAL</td>
                      <td colSpan={2}>{monthRows.length} Month(s)</td>
                      <td className="text-right whitespace-nowrap">
                        {formatCurrency(summary.totalBilled)}
                      </td>
                      <td className="text-right whitespace-nowrap text-[#065f46]">
                        {formatCurrency(summary.totalReceived)}
                      </td>
                      <td className="text-right whitespace-nowrap text-amber-800">
                        {formatCurrency(summary.totalDeduction)}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        {formatCurrency(summary.totalPending)}
                      </td>
                      <td className="text-right whitespace-nowrap text-rose-800">
                        {formatCurrency(summary.totalExpenses)}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        {formatCurrency(summary.totalProfit)}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        {formatCurrency(summary.firmShare)}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        {formatCurrency(summary.xyzShare)}
                      </td>
                    </tr>
                    {monthRows.map((r, i) => (
                      <tr key={r.monthKey}>
                        <td className="text-center font-semibold text-slate-500">
                          {i + 1}
                        </td>
                        <td className="font-semibold text-slate-900 whitespace-nowrap">
                          {r.monthLabel}
                        </td>
                        <td className="whitespace-nowrap text-slate-700">{r.billNo}</td>
                        <td className="text-right whitespace-nowrap font-semibold">
                          {formatCurrency(r.billAmount)}
                        </td>
                        <td className="text-right whitespace-nowrap font-bold text-[#065f46]">
                          {formatCurrency(r.receivedCheque)}
                        </td>
                        <td className="text-right whitespace-nowrap text-amber-800">
                          {formatCurrency(r.totalDeduction)}
                        </td>
                        <td className="text-right whitespace-nowrap font-semibold">
                          {formatCurrency(r.pendingBillBalance)}
                        </td>
                        <td className="text-right whitespace-nowrap text-rose-700">
                          {formatCurrency(r.monthExpense)}
                        </td>
                        <td
                          className={`text-right whitespace-nowrap font-bold ${
                            r.netMonthProfit >= 0 ? "text-[#065f46]" : "text-rose-700"
                          }`}
                        >
                          {formatCurrency(r.netMonthProfit)}
                        </td>
                        <td className="text-right whitespace-nowrap font-semibold text-[#065f46]">
                          {formatCurrency(r.firmShare)}
                        </td>
                        <td className="text-right whitespace-nowrap font-semibold text-amber-800">
                          {formatCurrency(r.xyzShare)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export function TenderLedgerModal({
  isOpen,
  onClose,
  tenderId,
  tenderInfo = null,
  bills = null,
}) {
  if (!isOpen || !tenderId) return null;
  return (
    <TenderLedgerInner
      key={`${tenderId}_ledger`}
      onClose={onClose}
      tenderId={tenderId}
      tenderInfo={tenderInfo}
      bills={bills}
    />
  );
}

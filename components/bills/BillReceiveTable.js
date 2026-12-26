"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Eye } from "lucide-react";
import { Pagination, resolvePageSize } from "@/components/common/Pagination";
import { TenderBillReportButton } from "@/components/common/TenderBillReportModal";
import { TenderLedgerButton } from "@/components/common/TenderLedgerModal";
import {
  isAttendanceSheetCompleted,
  makeBillReportDocId,
} from "@/services/billReportService";
import { updateBillReceiveDetails } from "@/services/billingService";
import { formatCurrency, formatMonthLabel } from "@/utils/formatters";
import { useToast } from "@/contexts/ToastContext";

function toNum(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function getMonthDisplay(bill) {
  if (bill?.billingMonthLabel && !/^\d{4}-\d{2}$/.test(bill.billingMonthLabel)) {
    return bill.billingMonthLabel;
  }
  return formatMonthLabel(bill?.billingMonth);
}

export function resolveBillReceiveAmounts(bill, report) {
  const reportGrandTotal =
    toNum(report?.bBillAmountWithoutTax) + toNum(report?.bGst18);
  const amount =
    bill.billAmount !== undefined && bill.billAmount !== null && toNum(bill.billAmount) > 0
      ? toNum(bill.billAmount)
      : reportGrandTotal > 0
      ? reportGrandTotal
      : toNum(bill.billAmount);

  const received =
    bill.receivedAmount !== undefined &&
    bill.receivedAmount !== null &&
    toNum(bill.receivedAmount) > 0
      ? toNum(bill.receivedAmount)
      : toNum(report?.bReceiveCheque);

  const tds =
    bill.tdsAmount !== undefined && bill.tdsAmount !== null && toNum(bill.tdsAmount) > 0
      ? toNum(bill.tdsAmount)
      : toNum(report?.bTds);

  const gst =
    bill.gstDeductionAmount !== undefined &&
    bill.gstDeductionAmount !== null &&
    toNum(bill.gstDeductionAmount) > 0
      ? toNum(bill.gstDeductionAmount)
      : toNum(report?.bGstDeduction);

  const difference =
    bill.differenceAmount !== undefined &&
    bill.differenceAmount !== null &&
    toNum(bill.differenceAmount) > 0
      ? toNum(bill.differenceAmount)
      : toNum(report?.bDifference);

  const totalBalance = amount - (received + tds + gst + difference);
  return { amount, received, tds, gst, difference, totalBalance };
}

function resolveBaseRowValues(bill, report) {
  const { amount, received, tds, gst, difference } = resolveBillReceiveAmounts(
    bill,
    report
  );

  return {
    departmentSendDate:
      bill.supervisorBillDate ||
      bill.departmentSendDate ||
      report?.bBillDate ||
      "",
    billNumber: bill.billNumber || report?.bBillNo || "",
    billAmount: amount > 0 ? String(amount) : "",
    lastReceivedDate: bill.lastReceivedDate || report?.bChequeDate || "",
    receivedAmount: received > 0 ? String(received) : "",
    tdsAmount: tds > 0 ? String(tds) : "",
    gstDeductionAmount: gst > 0 ? String(gst) : "",
    differenceAmount: difference > 0 ? String(difference) : "",
  };
}

function resolveEffectiveRow(bill, report, draft) {
  const base = resolveBaseRowValues(bill, report);
  const merged = draft ? { ...base, ...draft } : base;
  const amount = toNum(merged.billAmount);
  const received = toNum(merged.receivedAmount);
  const tds = toNum(merged.tdsAmount);
  const gst = toNum(merged.gstDeductionAmount);
  const difference = toNum(merged.differenceAmount);
  const totalBalance = amount - (received + tds + gst + difference);
  return {
    base,
    merged,
    numeric: {
      amount,
      received,
      tds,
      gst,
      difference,
      totalBalance,
    },
  };
}

export function BillReceiveTable({
  filtered,
  paginated,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange = null,
  billReportMap,
  tenderMap = {},
  userProfile,
  onOpenReport,
  onOpenLedger,
  onViewBill,
}) {
  const toast = useToast();
  const [draftsById, setDraftsById] = useState({});
  const [savingId, setSavingId] = useState(null);

  const handleFieldChange = (bill, report, key, value) => {
    setDraftsById((prev) => {
      const current = prev[bill.id] || resolveBaseRowValues(bill, report);
      return {
        ...prev,
        [bill.id]: {
          ...current,
          [key]: value,
        },
      };
    });
  };

  const isRowDirty = (bill, report) => {
    const draft = draftsById[bill.id];
    if (!draft) return false;
    const base = resolveBaseRowValues(bill, report);
    return Object.keys(base).some((k) => String(draft[k] ?? "") !== String(base[k] ?? ""));
  };

  const handleSaveRow = async (bill, report, overrideFields = null) => {
    const draft = overrideFields || draftsById[bill.id];
    if (!draft) return;
    if (!overrideFields && !isRowDirty(bill, report)) return;

    setSavingId(bill.id);
    try {
      await updateBillReceiveDetails(
        bill,
        {
          departmentSendDate: draft.departmentSendDate,
          billNumber: draft.billNumber,
          billAmount: toNum(draft.billAmount),
          lastReceivedDate: draft.lastReceivedDate,
          receivedAmount: toNum(draft.receivedAmount),
          tdsAmount: toNum(draft.tdsAmount),
          gstDeductionAmount: toNum(draft.gstDeductionAmount),
          differenceAmount: toNum(draft.differenceAmount),
        },
        userProfile
      );
      setDraftsById((prev) => {
        if (prev[bill.id] !== draft) return prev;
        const next = { ...prev };
        delete next[bill.id];
        return next;
      });
      toast.success(`Bill receive details saved for ${bill.tenderUniqueId}.`);
    } catch (err) {
      toast.error(err?.message || "Failed to save bill receive details.");
    } finally {
      setSavingId(null);
    }
  };

  const totals = filtered.reduce(
    (acc, bill) => {
      const report = billReportMap[makeBillReportDocId(bill.tenderId, bill.billingMonth)];
      const { numeric } = resolveEffectiveRow(bill, report, draftsById[bill.id]);
      acc.amount += numeric.amount;
      acc.received += numeric.received;
      acc.tds += numeric.tds;
      acc.gst += numeric.gst;
      acc.difference += numeric.difference;
      acc.totalBalance += numeric.totalBalance;
      return acc;
    },
    { amount: 0, received: 0, tds: 0, gst: 0, difference: 0, totalBalance: 0 }
  );

  const cellBorder = "border-r border-b border-slate-500";
  const bodyCellBorder = "border-r border-b border-slate-300";

  const effectivePageSize = resolvePageSize(pageSize, filtered.length);

  return (
    <div className="ledger-table-wrap">
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-left">
          <thead className="sticky top-0 z-15">
            {/* Group Header Row matching Excel Format */}
            <tr className="text-[11px] font-bold text-slate-950 text-center">
              <th
                colSpan={3}
                className={`py-1.5 px-2 bg-slate-100 ${cellBorder} whitespace-nowrap`}
              >
                Tender Details
              </th>
              <th
                colSpan={4}
                className={`py-1.5 px-2 bg-[#ffff00] ${cellBorder} whitespace-nowrap`}
              >
                bill send
              </th>
              <th className={`w-2.5 min-w-[10px] p-0 bg-[#7c2d12] ${cellBorder}`} />
              <th
                colSpan={4}
                className={`py-1.5 px-2 bg-[#a3e635] ${cellBorder} whitespace-nowrap`}
              >
                received cheque
              </th>
              <th className={`w-2.5 min-w-[10px] p-0 bg-[#7c2d12] ${cellBorder}`} />
              <th
                colSpan={3}
                className={`py-1.5 px-2 bg-[#f5b7c1] ${cellBorder} whitespace-nowrap`}
              >
                difference
              </th>
              <th
                colSpan={1}
                className={`py-1.5 px-2 bg-[#9e9463] ${cellBorder} whitespace-nowrap`}
              >
                all balance
              </th>
              <th className="py-1.5 px-2 bg-slate-100 border-b border-slate-500 whitespace-nowrap">
                Action
              </th>
            </tr>

            {/* Column Numbers Row (1 - 12) */}
            <tr className="bg-[#b8cce4] text-slate-950 text-[10.5px] font-bold text-center">
              <th className={`py-1 px-2 ${cellBorder} whitespace-nowrap`}>S.No</th>
              <th className={`py-1 px-2 ${cellBorder} whitespace-nowrap`}>Tender</th>
              <th className={`py-1 px-2 ${cellBorder} whitespace-nowrap`}>Dept / Loc</th>
              <th className={`py-1 px-2 ${cellBorder}`}>1</th>
              <th className={`py-1 px-2 ${cellBorder}`}>2</th>
              <th className={`py-1 px-2 ${cellBorder}`}>3</th>
              <th className={`py-1 px-2 ${cellBorder}`}>4</th>
              <th className={`w-2.5 min-w-[10px] p-0 bg-[#7c2d12] ${cellBorder}`} />
              <th className={`py-1 px-2 ${cellBorder}`}>5</th>
              <th className={`py-1 px-2 ${cellBorder}`}>6</th>
              <th className={`py-1 px-2 ${cellBorder}`}>7</th>
              <th className={`py-1 px-2 ${cellBorder}`}>8</th>
              <th className={`w-2.5 min-w-[10px] p-0 bg-[#7c2d12] ${cellBorder}`} />
              <th className={`py-1 px-2 ${cellBorder}`}>9</th>
              <th className={`py-1 px-2 ${cellBorder}`}>10</th>
              <th className={`py-1 px-2 ${cellBorder}`}>11</th>
              <th className={`py-1 px-2 ${cellBorder}`}>12</th>
              <th className="py-1 px-2 border-b border-slate-500 whitespace-nowrap">-</th>
            </tr>

            {/* Field Header Row (Orange) */}
            <tr className="bg-[#f4b084] text-slate-950 text-[11px] font-bold">
              <th className={`py-2 px-2 text-center ${cellBorder} whitespace-nowrap`}>
                SN
              </th>
              <th className={`py-2 px-2.5 ${cellBorder} whitespace-nowrap`}>
                Unique ID &amp; Firm
              </th>
              <th className={`py-2 px-2.5 ${cellBorder} whitespace-nowrap`}>
                Location, Dept &amp; Work Type
              </th>
              <th className={`py-2 px-2.5 ${cellBorder} whitespace-nowrap`}>Bill Date</th>
              <th className={`py-2 px-2.5 ${cellBorder} whitespace-nowrap`}>Bill no.</th>
              <th className={`py-2 px-2.5 ${cellBorder} whitespace-nowrap`}>month</th>
              <th className={`py-2 px-2.5 text-right ${cellBorder} whitespace-nowrap`}>
                amount
              </th>
              <th className={`w-2.5 min-w-[10px] p-0 bg-[#7c2d12] ${cellBorder}`} />
              <th className={`py-2 px-2.5 ${cellBorder} whitespace-nowrap`}>Date</th>
              <th className={`py-2 px-2.5 ${cellBorder} whitespace-nowrap`}>bill no.</th>
              <th className={`py-2 px-2.5 ${cellBorder} whitespace-nowrap`}>month</th>
              <th className={`py-2 px-2.5 text-right ${cellBorder} whitespace-nowrap`}>
                R cheque
              </th>
              <th className={`w-2.5 min-w-[10px] p-0 bg-[#7c2d12] ${cellBorder}`} />
              <th className={`py-2 px-2.5 text-right ${cellBorder} whitespace-nowrap`}>
                TDS
              </th>
              <th className={`py-2 px-2.5 text-right ${cellBorder} whitespace-nowrap`}>
                GST TDS
              </th>
              <th className={`py-2 px-2.5 text-right ${cellBorder} whitespace-nowrap`}>
                Difference
              </th>
              <th className={`py-2 px-2.5 text-right ${cellBorder} whitespace-nowrap`}>
                Total
              </th>
              <th className="py-2 px-2.5 text-right border-b border-slate-500 whitespace-nowrap">
                Action
              </th>
            </tr>
          </thead>

          <tbody>
            {/* Total Summary Row */}
            <tr className="bg-[#fde8c8] text-slate-950 text-[11.5px] font-bold">
              <td className={`py-1.5 px-2 text-center ${bodyCellBorder}`}>TOTAL</td>
              <td colSpan={5} className={`py-1.5 px-2.5 ${bodyCellBorder}`}>
                {filtered.length} Received Bill(s)
              </td>
              <td className={`py-1.5 px-2.5 text-right whitespace-nowrap ${bodyCellBorder}`}>
                {formatCurrency(totals.amount)}
              </td>
              <td className={`w-2.5 min-w-[10px] p-0 bg-[#7c2d12] ${bodyCellBorder}`} />
              <td colSpan={3} className={`py-1.5 px-2 text-center ${bodyCellBorder}`}>
                -
              </td>
              <td className={`py-1.5 px-2.5 text-right whitespace-nowrap ${bodyCellBorder}`}>
                {formatCurrency(totals.received)}
              </td>
              <td className={`w-2.5 min-w-[10px] p-0 bg-[#7c2d12] ${bodyCellBorder}`} />
              <td className={`py-1.5 px-2.5 text-right whitespace-nowrap ${bodyCellBorder}`}>
                {formatCurrency(totals.tds)}
              </td>
              <td className={`py-1.5 px-2.5 text-right whitespace-nowrap ${bodyCellBorder}`}>
                {formatCurrency(totals.gst)}
              </td>
              <td className={`py-1.5 px-2.5 text-right whitespace-nowrap ${bodyCellBorder}`}>
                {formatCurrency(totals.difference)}
              </td>
              <td className={`py-1.5 px-2.5 text-right whitespace-nowrap ${bodyCellBorder}`}>
                {formatCurrency(totals.totalBalance)}
              </td>
              <td className="py-1.5 px-2 text-center border-b border-slate-300">-</td>
            </tr>

            {paginated.map((b, idx) => {
              const report =
                billReportMap[makeBillReportDocId(b.tenderId, b.billingMonth)] || null;
              const linkedTender = tenderMap[b.tenderId] || null;
              const sheetCompleted = isAttendanceSheetCompleted(report);
              const { merged, numeric } = resolveEffectiveRow(
                b,
                report,
                draftsById[b.id]
              );
              const dirty = isRowDirty(b, report);
              const isSaving = savingId === b.id;
              const monthText = getMonthDisplay(b);
              const inputCls =
                "px-2 py-1 text-xs border border-slate-300 rounded bg-white text-slate-900 font-semibold focus:outline-none focus:border-[#0b6e4f]";

              const effectivePageSize = resolvePageSize(pageSize, filtered.length);

  return (
                <tr
                  key={b.id}
                  className={idx % 2 === 0 ? "bg-white" : "bg-[#fefce8]"}
                >
                  <td
                    className={`py-2 px-2 text-center font-semibold text-slate-500 ${bodyCellBorder}`}
                  >
                    {filtered.length - ((page - 1) * effectivePageSize + idx)}
                  </td>
                  <td className={`py-2 px-2.5 whitespace-nowrap ${bodyCellBorder}`}>
                    <Link
                      href={`/tenders?id=${b.tenderId}`}
                      className="font-mono font-semibold text-[#0b6e4f] hover:underline block"
                    >
                      {b.tenderUniqueId}
                    </Link>
                    <span className="text-[11px] text-slate-600">{b.firmName}</span>
                  </td>
                  <td className={`py-2 px-2.5 ${bodyCellBorder} min-w-[190px]`}>
                    <div className="font-semibold text-slate-900 leading-snug">
                      {b.departmentName || linkedTender?.departmentName || "-"}
                    </div>
                    <div className="text-[11px] text-[#0b6e4f] font-medium">
                      {b.workTypeName || linkedTender?.workTypeName || "-"}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Loc: {b.location || linkedTender?.location || "-"}
                    </div>
                  </td>

                  {/* 1. bill send -> Date */}
                  <td className={`py-1.5 px-1.5 ${bodyCellBorder}`}>
                    <input
                      type="date"
                      value={merged.departmentSendDate}
                      disabled={isSaving}
                      onChange={(e) =>
                        handleFieldChange(b, report, "departmentSendDate", e.target.value)
                      }
                      onBlur={() => handleSaveRow(b, report)}
                      className={`${inputCls} w-[124px]`}
                    />
                  </td>

                  {/* 2. bill send -> Bill no. */}
                  <td className={`py-1.5 px-1.5 ${bodyCellBorder}`}>
                    <input
                      type="text"
                      value={merged.billNumber}
                      placeholder="Bill no."
                      disabled={isSaving}
                      onChange={(e) =>
                        handleFieldChange(b, report, "billNumber", e.target.value)
                      }
                      onBlur={() => handleSaveRow(b, report)}
                      className={`${inputCls} w-24`}
                    />
                  </td>

                  {/* 3. bill send -> month */}
                  <td
                    className={`py-2 px-2.5 font-semibold text-slate-900 whitespace-nowrap ${bodyCellBorder}`}
                  >
                    {monthText}
                  </td>

                  {/* 4. bill send -> amount */}
                  <td className={`py-1.5 px-1.5 ${bodyCellBorder}`}>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={merged.billAmount}
                      placeholder="0"
                      disabled={isSaving}
                      onChange={(e) =>
                        handleFieldChange(b, report, "billAmount", e.target.value)
                      }
                      onBlur={() => handleSaveRow(b, report)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          e.currentTarget.blur();
                        }
                      }}
                      className={`${inputCls} w-24 text-right`}
                    />
                  </td>

                  {/* Brown Divider 1 */}
                  <td className={`w-2.5 min-w-[10px] p-0 bg-[#7c2d12] ${bodyCellBorder}`} />

                  {/* 5. received cheque -> Date */}
                  <td className={`py-1.5 px-1.5 ${bodyCellBorder}`}>
                    <input
                      type="date"
                      value={merged.lastReceivedDate}
                      disabled={isSaving}
                      onChange={(e) =>
                        handleFieldChange(b, report, "lastReceivedDate", e.target.value)
                      }
                      onBlur={() => handleSaveRow(b, report)}
                      className={`${inputCls} w-[124px]`}
                    />
                  </td>

                  {/* 6. received cheque -> bill no. */}
                  <td
                    className={`py-2 px-2.5 font-semibold text-slate-900 whitespace-nowrap text-center ${bodyCellBorder}`}
                  >
                    {merged.billNumber || "-"}
                  </td>

                  {/* 7. received cheque -> month */}
                  <td
                    className={`py-2 px-2.5 font-semibold text-slate-900 whitespace-nowrap ${bodyCellBorder}`}
                  >
                    {monthText}
                  </td>

                  {/* 8. received cheque -> R cheque */}
                  <td className={`py-1.5 px-1.5 ${bodyCellBorder}`}>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={merged.receivedAmount}
                      placeholder="0"
                      disabled={isSaving}
                      onChange={(e) =>
                        handleFieldChange(b, report, "receivedAmount", e.target.value)
                      }
                      onBlur={() => handleSaveRow(b, report)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          e.currentTarget.blur();
                        }
                      }}
                      className={`${inputCls} w-24 text-right`}
                    />
                  </td>

                  {/* Brown Divider 2 */}
                  <td className={`w-2.5 min-w-[10px] p-0 bg-[#7c2d12] ${bodyCellBorder}`} />

                  {/* 9. difference -> TDS */}
                  <td className={`py-1.5 px-1.5 ${bodyCellBorder}`}>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={merged.tdsAmount}
                      placeholder="0"
                      disabled={isSaving}
                      onChange={(e) =>
                        handleFieldChange(b, report, "tdsAmount", e.target.value)
                      }
                      onBlur={() => handleSaveRow(b, report)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          e.currentTarget.blur();
                        }
                      }}
                      className={`${inputCls} w-20 text-right`}
                    />
                  </td>

                  {/* 10. difference -> GST */}
                  <td className={`py-1.5 px-1.5 ${bodyCellBorder}`}>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={merged.gstDeductionAmount}
                      placeholder="0"
                      disabled={isSaving}
                      onChange={(e) =>
                        handleFieldChange(b, report, "gstDeductionAmount", e.target.value)
                      }
                      onBlur={() => handleSaveRow(b, report)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          e.currentTarget.blur();
                        }
                      }}
                      className={`${inputCls} w-20 text-right`}
                    />
                  </td>

                  {/* 11. difference -> Difference */}
                  <td className={`py-1.5 px-1.5 ${bodyCellBorder}`}>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={merged.differenceAmount}
                      placeholder="0"
                      disabled={isSaving}
                      onChange={(e) =>
                        handleFieldChange(b, report, "differenceAmount", e.target.value)
                      }
                      onBlur={() => handleSaveRow(b, report)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          e.currentTarget.blur();
                        }
                      }}
                      className={`${inputCls} w-20 text-right`}
                    />
                  </td>

                  {/* 12. all balance -> Total */}
                  <td
                    className={`py-2 px-2.5 text-right font-bold whitespace-nowrap ${bodyCellBorder} ${
                      numeric.totalBalance === 0
                        ? "bg-[#dcfce7] text-[#065f46]"
                        : "bg-amber-50 text-amber-900"
                    }`}
                  >
                    {numeric.totalBalance.toLocaleString("en-IN", {
                      maximumFractionDigits: 2,
                    })}
                  </td>

                  {/* Action */}
                  <td className="py-2 px-2.5 text-right whitespace-nowrap border-b border-slate-300">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {dirty && (
                        <button
                          type="button"
                          disabled={isSaving}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleSaveRow(b, report)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0b6e4f] hover:bg-[#08523b] text-white text-[11px] font-semibold disabled:opacity-50"
                          title="Save Bill Receive Row"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Save
                        </button>
                      )}
                      <TenderBillReportButton
                        attendanceCompleted={sheetCompleted}
                        reportData={report}
                        tenderId={b.tenderId}
                        billingMonth={b.billingMonth}
                        monthLabel={monthText}
                        onSelectReport={(sheetId) => onOpenReport(b, sheetId)}
                      />
                      <TenderLedgerButton onClick={() => onOpenLedger?.(b)} />
                      <button
                        type="button"
                        onClick={() => onViewBill(b)}
                        className="inline-flex p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                        title="View Bill Details"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pagination
        currentPage={page}
        totalItems={filtered.length}
        pageSize={pageSize}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />
    </div>
  );
}

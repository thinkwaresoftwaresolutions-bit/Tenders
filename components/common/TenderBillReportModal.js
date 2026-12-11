"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  FileText,
  Download,
  Printer,
  ChevronDown,
  Save,
  Calendar,
  CheckCircle2,
  Plus,
  Trash2,
  Pencil,
  X,
} from "lucide-react";
import { Modal } from "@/components/common/Modal";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import {
  getBillingRecordsForTender,
} from "@/services/billingService";
import {
  BILL_REPORT_MENU_ITEMS,
  EMPTY_SHEET_FIELDS,
  getBillReportsForTender,
  getBillReportProgressMap,
  isAttendanceSheetCompleted,
  isBillSheetCompleted,
  isPfEsicSheetCompleted,
  isPositiveFilled,
  sanitizeOtherItems,
  saveBillReportSheetRow,
} from "@/services/billReportService";
import { getTenderById } from "@/services/tenderService";
import { exportRowsToExcel } from "@/utils/excelExport";
import {
  formatDate,
  formatMonthLabel,
  getCurrentMonthKey,
  getTodayISO,
} from "@/utils/formatters";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";

function escapeHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toNum(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function getSheetATotalSalary(fields) {
  return (
    toNum(fields?.aThisMonthSalary) +
    toNum(fields?.aDueLastMonth) -
    toNum(fields?.aAdvanceLastMonth)
  );
}

function getSheetBGrandTotal(fields) {
  return toNum(fields?.bBillAmountWithoutTax) + toNum(fields?.bGst18);
}

function getTnTInvestmentTotal(fields) {
  return (
    toNum(fields?.bGst18) +
    toNum(fields?.aThisMonthSalary) +
    toNum(fields?.cPfAmount) +
    toNum(fields?.cEsicAmount) +
    toNum(fields?.dOther)
  );
}

function getTnTBalance(fields) {
  return toNum(fields?.bReceiveCheque) - getTnTInvestmentTotal(fields);
}

function formatShareCell(fields, percent) {
  const pct = Number.isFinite(Number(percent)) ? Number(percent) : 0;
  const shareAmt = (getTnTBalance(fields) * pct) / 100;
  return `${formatNumCell(shareAmt)} (${pct}%)`;
}

function formatNumCell(val) {
  if (val === "" || val === null || val === undefined) return "0";
  const n = Number(val);
  if (!Number.isFinite(n)) return String(val);
  return n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

function getMonthDisplay(monthKey, rawLabel = "") {
  if (rawLabel && !/^\d{4}-\d{2}$/.test(rawLabel)) return rawLabel;
  if (!monthKey || monthKey === "DEFAULT") return "-";
  return formatMonthLabel(monthKey);
}

function replaceMonthPlaceholder(text, monthLabel) {
  if (!monthLabel || monthLabel === "-") return text;
  return String(text || "").replace(/\(MONTH\)/gi, `(${monthLabel})`);
}

/**
 * Dropdown button for every tender/bill row. Clicking opens the 5 Bill Report options
 * in a fixed portal menu so table scroll containers never clip the dropdown.
 */
export function TenderBillReportButton({
  onClick,
  onSelectReport,
  label = "Ready Bill Report",
  monthLabel = "",
  attendanceCompleted = null,
  reportData = undefined,
  tenderId = "",
  billingMonth = "",
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const [fetchedReport, setFetchedReport] = useState(null);
  const btnRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open || reportData !== undefined || !tenderId) return;
    let active = true;
    getBillReportsForTender(tenderId)
      .then((list) => {
        if (!active) return;
        const matched = billingMonth
          ? list.find((item) => item.billingMonth === billingMonth) || list[0] || null
          : list[0] || null;
        setFetchedReport(matched);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, reportData, tenderId, billingMonth]);

  const effectiveReport = reportData !== undefined ? reportData : fetchedReport;
  const progressMap = useMemo(
    () => getBillReportProgressMap(effectiveReport),
    [effectiveReport]
  );
  const effectiveAttendanceCompleted =
    attendanceCompleted !== null ? attendanceCompleted : progressMap.A.completed;

  useEffect(() => {
    if (!open) return;
    const handleClose = (e) => {
      if (
        btnRef.current?.contains(e.target) ||
        menuRef.current?.contains(e.target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleScroll = () => setOpen(false);
    document.addEventListener("mousedown", handleClose);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleScroll);
    return () => {
      document.removeEventListener("mousedown", handleClose);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleScroll);
    };
  }, [open]);

  const handleToggle = () => {
    if (!open && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      const menuWidth = Math.min(390, window.innerWidth - 16);
      const estimatedHeight = 325;
      const openUpward =
        window.innerHeight - rect.bottom < estimatedHeight &&
        rect.top > estimatedHeight;
      const left = Math.max(
        8,
        Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8)
      );
      const top = Math.max(
        8,
        openUpward ? rect.top - estimatedHeight - 4 : rect.bottom + 4
      );
      setCoords({ top, left });
    }
    setOpen((prev) => !prev);
  };

  const handleChoose = (sheetId) => {
    setOpen(false);
    if (onSelectReport) {
      onSelectReport(sheetId);
    } else if (onClick) {
      onClick(sheetId);
    }
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={handleToggle}
        className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer border ${
          effectiveAttendanceCompleted === true
            ? "text-[#065f46] bg-[#dcfce7] hover:bg-[#0b6e4f] hover:text-white border-emerald-300"
            : "text-[#0b6e4f] bg-emerald-50 hover:bg-[#0b6e4f] hover:text-white border-emerald-200"
        }`}
        title="Open Ready Bill Report Menu"
      >
        <FileText className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
        {effectiveAttendanceCompleted === true && (
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
        )}
        <ChevronDown className="h-3 w-3 shrink-0" />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            style={{ top: coords.top, left: coords.left }}
            className="fixed z-50 w-[390px] max-w-[92vw] bg-white rounded-lg border border-slate-200 shadow-xl py-1.5"
          >
            <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-[#063b2b]">
              Select Ready Bill Report Sheet
            </div>
            {BILL_REPORT_MENU_ITEMS.map((item) => {
              const prog = progressMap[item.id] || {
                filled: 0,
                total: 1,
                percent: 0,
                completed: false,
              };
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleChoose(item.id)}
                  className="w-full text-left px-3 py-2 text-xs font-medium text-slate-800 hover:bg-emerald-50 hover:text-[#0b6e4f] transition-colors flex flex-col gap-1 border-b border-slate-100 last:border-b-0 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="h-3.5 w-3.5 text-[#0b6e4f] shrink-0" />
                      <span className="truncate font-semibold">
                        {replaceMonthPlaceholder(item.menuLabel, monthLabel)}
                      </span>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                        prog.completed
                          ? "bg-[#dcfce7] text-[#065f46]"
                          : prog.percent > 0
                          ? "bg-amber-50 text-amber-800"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {prog.completed ? "Completed" : `${prog.percent}%`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 pl-5 w-full">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          prog.completed
                            ? "bg-[#0b6e4f]"
                            : prog.percent > 0
                            ? "bg-amber-500"
                            : "bg-slate-200"
                        }`}
                        style={{ width: `${prog.percent}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-500 whitespace-nowrap">
                      {prog.percent}% ({prog.filled}/{prog.total})
                    </span>
                  </div>
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}

/**
 * Sheet schemas matching user-specified layouts (A through E).
 */
function buildSheetSchema(sheetId) {
  switch (sheetId) {
    case "A":
      return {
        title: "(A FILE) ATTENDENCE AND SALARY SHEET (MONTH)",
        groups: null,
        columns: [
          { num: "1", header: "S.No.", kind: "SN" },
          { num: "2", header: "FILE NO.", kind: "RUN", get: (r, info) => info.uniqueId },
          { num: "3", header: "MONTH", kind: "RUN", get: (r) => r.monthLabel },
          { num: "4", header: "DEPARTMENT", kind: "RUN", get: (r, info) => info.departmentName },
          { num: "5", header: "WORK TYPE", kind: "RUN", get: (r, info) => info.workTypeName },
          { num: "6", header: "DUE LAST MONTH", kind: "M", key: "aDueLastMonth", inputType: "number" },
          { num: "7", header: "ADVANCE LAST MONTH", kind: "M", key: "aAdvanceLastMonth", inputType: "number" },
          { num: "8", header: "PF ATTENDENCE", kind: "M", key: "aPfAttendance", inputType: "number" },
          { num: "9", header: "TOTAL ATTENDENCE", kind: "M", key: "aTotalAttendance", inputType: "number" },
          { num: "10", header: "THIS MONTH SALARY", kind: "M", key: "aThisMonthSalary", inputType: "number" },
          {
            num: "11",
            header: "TOTAL SALARY",
            kind: "AUTO",
            get: (r) => formatNumCell(getSheetATotalSalary(r.fields)),
          },
          { num: "12", header: "PAID SALARY", kind: "M", key: "aPaidSalary", inputType: "number" },
          {
            num: "13",
            header: "THIS MONTH DUE SALARY",
            kind: "AUTO",
            get: (r) =>
              formatNumCell(
                getSheetATotalSalary(r.fields) - toNum(r.fields.aPaidSalary)
              ),
          },
          {
            num: "14",
            header: "THIS MONTH ADVANCE SALARY",
            kind: "AUTO",
            get: (r) =>
              formatNumCell(
                toNum(r.fields.aPaidSalary) - getSheetATotalSalary(r.fields)
              ),
          },
        ],
      };
    case "B":
      return {
        title: "(B FILE) BILL AND CHEQUE RECEIVE DETAILS (MONTH)",
        groups: null,
        columns: [
          { num: "1", header: "S.No.", kind: "SN" },
          { num: "2", header: "FILE NO.", kind: "RUN", get: (r, info) => info.uniqueId },
          { num: "3", header: "MONTH", kind: "RUN", get: (r) => r.monthLabel },
          { num: "4", header: "DEPARTMENT", kind: "RUN", get: (r, info) => info.departmentName },
          { num: "5", header: "WORK TYPE", kind: "RUN", get: (r, info) => info.workTypeName },
          { num: "6", header: "BILL NO.", kind: "M", key: "bBillNo", inputType: "text" },
          { num: "7", header: "BILL DATE", kind: "M", key: "bBillDate", inputType: "date" },
          { num: "8", header: "BILL AMOUNT WITHOUT TEXT", kind: "M", key: "bBillAmountWithoutTax", inputType: "number" },
          { num: "9", header: "GST 18%", kind: "M", key: "bGst18", inputType: "number" },
          {
            num: "10",
            header: "GRAND TOTAL",
            kind: "AUTO",
            get: (r) => formatNumCell(getSheetBGrandTotal(r.fields)),
          },
          { num: "11", header: "Bill Attendence Qty", kind: "M", key: "bBillAttendance", inputType: "number" },
          { num: "12", header: "RECEIVE CHEQUE", kind: "M", key: "bReceiveCheque", inputType: "number" },
          { num: "13", header: "CHEQUE DATE", kind: "M", key: "bChequeDate", inputType: "date" },
          { num: "14", header: "TDS", kind: "M", key: "bTds", inputType: "number" },
          { num: "15", header: "GST", kind: "M", key: "bGstDeduction", inputType: "number" },
          { num: "16", header: "DIFFERENCE", kind: "M", key: "bDifference", inputType: "number" },
          {
            num: "17",
            header: "DUE AMOUNT",
            kind: "AUTO",
            get: (r) => {
              const due =
                getSheetBGrandTotal(r.fields) -
                toNum(r.fields.bReceiveCheque) -
                toNum(r.fields.bTds) -
                toNum(r.fields.bGstDeduction) -
                toNum(r.fields.bDifference);
              return formatNumCell(due);
            },
          },
        ],
      };
    case "C":
      return {
        title: "(C FILE) PF AND ESIC ATTENDENCE (MONTH)",
        groups: null,
        columns: [
          { num: "1", header: "S.No.", kind: "SN" },
          { num: "2", header: "FILE NO.", kind: "RUN", get: (r, info) => info.uniqueId },
          { num: "3", header: "MONTH", kind: "RUN", get: (r) => r.monthLabel },
          { num: "4", header: "DEPARTMENT", kind: "RUN", get: (r, info) => info.departmentName },
          { num: "5", header: "WORK TYPE", kind: "RUN", get: (r, info) => info.workTypeName },
          {
            num: "6",
            header: "PF ATTENDENCE",
            kind: "AUTO",
            refTag: "AUTO (A)",
            get: (r) => formatNumCell(r.fields.aPfAttendance),
          },
          { num: "7", header: "PF AMOUNT", kind: "M", key: "cPfAmount", inputType: "number" },
          { num: "8", header: "ESIC AMOUNT", kind: "M", key: "cEsicAmount", inputType: "number" },
        ],
      };
    case "D":
      return {
        title: "(D FILE) T & T FILE (MONTH)",
        groups: [
          { label: "Department", span: 4, cls: "bg-[#bae6fd] text-slate-900" },
          { label: "Received", span: 7, cls: "bg-[#e7e5e4] text-slate-900" },
          { label: "Investment", span: 8, cls: "bg-[#fecdd3] text-slate-900" },
          { label: "Share (%)", span: 2, cls: "bg-[#fef3c7] text-slate-900" },
        ],
        columns: [
          { num: "1", header: "Sr. No", kind: "SN" },
          { num: "2", header: "FILE NO.", kind: "RUN", get: (r, info) => info.uniqueId },
          { num: "3", header: "MONTH", kind: "RUN", get: (r) => r.monthLabel },
          { num: "4", header: "DEPARTMENT", kind: "RUN", get: (r, info) => info.departmentName },
          { num: "5", header: "Work type", kind: "RUN", get: (r, info) => info.workTypeName },
          { num: "6", header: "Bill number", kind: "AUTO", refTag: "AUTO [B6]", get: (r) => r.fields.bBillNo || "-" },
          { num: "7", header: "Bill amount without tax", kind: "AUTO", refTag: "AUTO [B8]", get: (r) => formatNumCell(r.fields.bBillAmountWithoutTax) },
          { num: "8", header: "GST 18%", kind: "AUTO", refTag: "AUTO [B9]", get: (r) => formatNumCell(r.fields.bGst18) },
          { num: "9", header: "Grand total", kind: "AUTO", refTag: "AUTO [B10]", get: (r) => formatNumCell(getSheetBGrandTotal(r.fields)) },
          { num: "10", header: "Bill Attendence Qty", kind: "AUTO", refTag: "AUTO [B11]", get: (r) => formatNumCell(r.fields.bBillAttendance) },
          { num: "11", header: "Receive cheque", kind: "AUTO", refTag: "AUTO [B12]", get: (r) => formatNumCell(r.fields.bReceiveCheque) },
          { num: "12", header: "GST 18%", kind: "AUTO", refTag: "AUTO [B9]", get: (r) => formatNumCell(r.fields.bGst18) },
          { num: "13", header: "THIS MONTH SALARY", kind: "AUTO", refTag: "AUTO [A10]", get: (r) => formatNumCell(r.fields.aThisMonthSalary) },
          { num: "14", header: "PF", kind: "AUTO", refTag: "AUTO [C7]", get: (r) => formatNumCell(r.fields.cPfAmount) },
          { num: "15", header: "ESI", kind: "AUTO", refTag: "AUTO [C8]", get: (r) => formatNumCell(r.fields.cEsicAmount) },
          { num: "16", header: "Other", kind: "M", key: "dOther", inputType: "otherItems" },
          {
            num: "17",
            header: "Total",
            kind: "AUTO",
            refTag: "AUTO",
            get: (r) => formatNumCell(getTnTInvestmentTotal(r.fields)),
          },
          {
            num: "18",
            header: "Balance",
            kind: "AUTO",
            refTag: "AUTO",
            get: (r) => formatNumCell(getTnTBalance(r.fields)),
          },
          { num: "19", header: "ACTUAL ATT.", kind: "AUTO", refTag: "AUTO [A9]", get: (r) => formatNumCell(r.fields.aTotalAttendance) },
          {
            num: "20",
            header: "Firm %",
            kind: "AUTO",
            refTag: "AUTO [70%]",
            get: (r, rowInfo) =>
              formatShareCell(r.fields, rowInfo?.tntFirmPercent ?? 70),
          },
          {
            num: "21",
            header: "Share %",
            kind: "AUTO",
            refTag: "AUTO [30%]",
            get: (r, rowInfo) =>
              formatShareCell(r.fields, rowInfo?.tntXyzPercent ?? 30),
          },
        ],
      };
    case "E":
      return {
        title: "(E FILE) GSTR 1",
        groups: null,
        columns: [
          { num: "1", header: "S.No.", kind: "SN" },
          { num: "2", header: "FILE NO.", kind: "RUN", get: (r, info) => info.uniqueId },
          { num: "3", header: "MONTH", kind: "RUN", get: (r) => r.monthLabel },
          { num: "4", header: "DEPARTMENT", kind: "RUN", get: (r, info) => info.departmentName },
          { num: "5", header: "WORK TYPE", kind: "RUN", get: (r, info) => info.workTypeName },
          { num: "6", header: "BILL DATE", kind: "AUTO", refTag: "AUTO [B7]", get: (r) => formatDate(r.fields.bBillDate) },
          { num: "7", header: "Bill Number", kind: "AUTO", refTag: "AUTO [B6]", get: (r) => r.fields.bBillNo || "-" },
          { num: "8", header: "GST No.", kind: "M", key: "eGstNo", inputType: "text" },
          { num: "9", header: "B2B/B2C", kind: "M", key: "eB2bB2c", inputType: "b2b" },
          { num: "", header: "DEPARTMENT", kind: "RUN", get: (r, info) => info.departmentName },
          { num: "10", header: "Bill of month", kind: "RUN", get: (r) => r.monthLabel },
          { num: "11", header: "Work type", kind: "RUN", get: (r, info) => info.workTypeName },
          { num: "12", header: "W.Tax Amt", kind: "M", key: "eWTaxAmt", inputType: "number" },
          { num: "13", header: "Cess", kind: "M", key: "eCess", inputType: "number" },
          { num: "14", header: "IGST", kind: "M", key: "eIgst", inputType: "number" },
          { num: "15", header: "CGST 9%", kind: "M", key: "eCgst9", inputType: "number" },
          { num: "16", header: "SGST 9%", kind: "M", key: "eSgst9", inputType: "number" },
          { num: "17", header: "GST 18%", kind: "M", key: "eGst18", inputType: "number" },
          { num: "18", header: "Grand total", kind: "M", key: "eGrandTotal", inputType: "number" },
        ],
      };
    default:
      return buildSheetSchema("A");
  }
}

function TenderBillReportInner({
  onClose,
  tenderId,
  tenderInfo = null,
  bills = null,
  initialSheet = "A",
  defaultMonth = "",
}) {
  const { userProfile } = useAuth();
  const toast = useToast();

  const [activeSheet, setActiveSheet] = useState(initialSheet || "A");
  const [selectedMonth, setSelectedMonth] = useState(defaultMonth || "");
  const [fetchedBillsState, setFetchedBillsState] = useState({ tenderId: "", list: [] });
  const [tenderDocState, setTenderDocState] = useState({ tenderId: "", doc: null });
  const [savedSheetsState, setSavedSheetsState] = useState({ tenderId: "", list: [] });
  const [draftsByMonth, setDraftsByMonth] = useState({});
  const [saving, setSaving] = useState(false);
  const [dirtyMonths, setDirtyMonths] = useState({});
  const [otherPopupState, setOtherPopupState] = useState(null);
  const [otherName, setOtherName] = useState("");
  const [otherAmount, setOtherAmount] = useState("");
  const [editingOtherId, setEditingOtherId] = useState(null);
  const [savingOther, setSavingOther] = useState(false);

  useEffect(() => {
    if (!tenderId) return;
    let active = true;

    const needTenderDoc =
      !tenderInfo?.workTypeName || tenderInfo?.tntFirmPercent === undefined;
    const tasks = [getBillReportsForTender(tenderId)];
    if (!Array.isArray(bills)) {
      tasks.push(getBillingRecordsForTender(tenderId));
    }
    if (needTenderDoc) {
      tasks.push(getTenderById(tenderId));
    }

    Promise.all(tasks)
      .then((results) => {
        if (!active) return;
        let idx = 0;
        const sheetsList = results[idx++] || [];
        setSavedSheetsState({ tenderId, list: sheetsList });

        if (!Array.isArray(bills)) {
          const bList = results[idx++] || [];
          setFetchedBillsState({ tenderId, list: bList });
        }
        if (needTenderDoc) {
          const tDoc = results[idx++] || null;
          setTenderDocState({ tenderId, doc: tDoc });
        }
      })
      .catch(() => {
        if (!active) return;
        setSavedSheetsState({ tenderId, list: [] });
      });

    return () => {
      active = false;
    };
  }, [tenderId, bills, tenderInfo?.workTypeName, tenderInfo?.tntFirmPercent]);

  const loading = Boolean(
    tenderId &&
      (savedSheetsState.tenderId !== tenderId ||
        (!Array.isArray(bills) && fetchedBillsState.tenderId !== tenderId))
  );

  const tenderBills = useMemo(() => {
    if (!tenderId) return [];
    const source = Array.isArray(bills)
      ? bills.filter((b) => b.tenderId === tenderId)
      : fetchedBillsState.tenderId === tenderId
      ? fetchedBillsState.list
      : [];
    return [...source].sort((a, b) =>
      (b.billingMonth || "").localeCompare(a.billingMonth || "")
    );
  }, [tenderId, bills, fetchedBillsState]);

  const info = useMemo(() => {
    const first = tenderBills[0] || {};
    const fetchedTender =
      tenderDocState.tenderId === tenderId ? tenderDocState.doc : null;
    return {
      uniqueId:
        tenderInfo?.uniqueId || fetchedTender?.uniqueId || first.tenderUniqueId || "-",
      tenderNumber:
        tenderInfo?.tenderNumber ||
        fetchedTender?.tenderNumber ||
        first.tenderNumber ||
        "-",
      firmName:
        tenderInfo?.firmName || fetchedTender?.firmName || first.firmName || "-",
      partnerName:
        tenderInfo?.partnerName ||
        fetchedTender?.partnerName ||
        first.partnerName ||
        "Direct",
      departmentName:
        tenderInfo?.departmentName ||
        fetchedTender?.departmentName ||
        first.departmentName ||
        "-",
      workTypeName:
        tenderInfo?.workTypeName ||
        fetchedTender?.workTypeName ||
        first.workTypeName ||
        "-",
      tenderValue: Number(
        tenderInfo?.tenderValue ??
          fetchedTender?.tenderValue ??
          first.tenderValue ??
          0
      ),
      tenderEndDate:
        tenderInfo?.tenderEndDate ||
        fetchedTender?.tenderEndDate ||
        first.tenderEndDate ||
        "",
      tntFirmPercent: Number(
        tenderInfo?.tntFirmPercent ?? fetchedTender?.tntFirmPercent ?? 70
      ),
      tntXyzPercent: Number(
        tenderInfo?.tntXyzPercent ?? fetchedTender?.tntXyzPercent ?? 30
      ),
    };
  }, [tenderInfo, tenderDocState, tenderId, tenderBills]);

  // Distinct month keys from Tender Run billing records (fallback to current month if no bills sent yet)
  const monthEntries = useMemo(() => {
    const map = new Map();
    tenderBills.forEach((b) => {
      const mKey = b.billingMonth || "DEFAULT";
      if (!map.has(mKey)) {
        map.set(mKey, {
          monthKey: mKey,
          monthLabel: getMonthDisplay(mKey, b.billingMonthLabel),
          bill: b,
        });
      }
    });
    if (savedSheetsState.tenderId === tenderId) {
      savedSheetsState.list.forEach((s) => {
        const mKey = s.billingMonth || "DEFAULT";
        if (!map.has(mKey)) {
          map.set(mKey, {
            monthKey: mKey,
            monthLabel: getMonthDisplay(mKey),
            bill: null,
          });
        }
      });
    }
    if (map.size === 0) {
      const curr = getCurrentMonthKey();
      map.set(curr, {
        monthKey: curr,
        monthLabel: formatMonthLabel(curr),
        bill: null,
      });
    }
    return Array.from(map.values()).sort((a, b) =>
      b.monthKey.localeCompare(a.monthKey)
    );
  }, [tenderBills, savedSheetsState, tenderId]);

  const savedByMonth = useMemo(() => {
    const map = {};
    if (savedSheetsState.tenderId === tenderId) {
      savedSheetsState.list.forEach((docItem) => {
        map[docItem.billingMonth || "DEFAULT"] = docItem;
      });
    }
    return map;
  }, [savedSheetsState, tenderId]);

  const effectiveSelectedMonth = useMemo(() => {
    if (selectedMonth && monthEntries.some((m) => m.monthKey === selectedMonth)) {
      return selectedMonth;
    }
    if (defaultMonth && monthEntries.some((m) => m.monthKey === defaultMonth)) {
      return defaultMonth;
    }
    return monthEntries[0]?.monthKey || "";
  }, [selectedMonth, defaultMonth, monthEntries]);

  const visibleEntries = useMemo(() => {
    if (selectedMonth === "ALL") return monthEntries;
    const match = monthEntries.filter((m) => m.monthKey === effectiveSelectedMonth);
    return match.length > 0 ? match : monthEntries;
  }, [selectedMonth, monthEntries, effectiveSelectedMonth]);

  const getFieldsForMonth = (monthKey, billObj) => {
    const saved = savedByMonth[monthKey];
    const draft = draftsByMonth[monthKey];
    const base = { ...EMPTY_SHEET_FIELDS };
    if (billObj) {
      base.bBillNo = billObj.billNumber || "";
      base.bBillDate = billObj.departmentSendDate || "";
    }
    if (saved) {
      Object.keys(EMPTY_SHEET_FIELDS).forEach((k) => {
        if (k === "dOtherItems") {
          base.dOtherItems = sanitizeOtherItems(saved.dOtherItems);
        } else if (saved[k] !== undefined && saved[k] !== null) {
          base[k] = saved[k];
        }
      });
    }
    if (draft) {
      Object.assign(base, draft);
      if (draft.dOtherItems !== undefined) {
        base.dOtherItems = sanitizeOtherItems(draft.dOtherItems);
      }
    }
    return base;
  };

  const rows = useMemo(
    () =>
      visibleEntries.map((entry) => ({
        monthKey: entry.monthKey,
        monthLabel: entry.monthLabel,
        fields: getFieldsForMonth(entry.monthKey, entry.bill),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleEntries, savedByMonth, draftsByMonth]
  );

  const schema = useMemo(() => buildSheetSchema(activeSheet), [activeSheet]);

  const activeMonthLabel = useMemo(() => {
    if (selectedMonth === "ALL") return "All Months";
    const found = monthEntries.find((m) => m.monthKey === effectiveSelectedMonth);
    return found?.monthLabel || "Month";
  }, [selectedMonth, monthEntries, effectiveSelectedMonth]);

  const displaySheetTitle = useMemo(
    () => replaceMonthPlaceholder(schema.title, activeMonthLabel.toUpperCase()),
    [schema.title, activeMonthLabel]
  );

  const completedRowsCount = useMemo(
    () => rows.filter((r) => isAttendanceSheetCompleted(r.fields)).length,
    [rows]
  );
  const allVisibleCompleted = rows.length > 0 && completedRowsCount === rows.length;

  const modalProgressMap = useMemo(
    () => getBillReportProgressMap(rows[0]?.fields || null),
    [rows]
  );

  const activeSheetProgress = modalProgressMap[activeSheet] || {
    percent: 0,
    completed: false,
  };
  const billCompletedRowsCount = useMemo(
    () => rows.filter((r) => isBillSheetCompleted(r.fields)).length,
    [rows]
  );
  const pfEsicCompletedRowsCount = useMemo(
    () => rows.filter((r) => isPfEsicSheetCompleted(r.fields)).length,
    [rows]
  );
  const allPfEsicCompleted = rows.length > 0 && pfEsicCompletedRowsCount === rows.length;
  const activeSheetCompleted =
    activeSheet === "A"
      ? allVisibleCompleted
      : activeSheet === "B"
      ? rows.length > 0 && billCompletedRowsCount === rows.length
      : activeSheet === "C"
      ? allPfEsicCompleted
      : activeSheetProgress.completed;

  const handleFieldChange = (monthKey, fieldKey, value, billObj) => {
    const currentFields = getFieldsForMonth(monthKey, billObj);
    setDraftsByMonth((prev) => ({
      ...prev,
      [monthKey]: {
        ...currentFields,
        [fieldKey]: value,
      },
    }));
    setDirtyMonths((prev) => ({ ...prev, [monthKey]: true }));
  };

  const handleOpenOtherPopup = (row, billObj) => {
    setOtherPopupState({
      monthKey: row.monthKey,
      monthLabel: row.monthLabel,
      billObj,
    });
    setOtherName("");
    setOtherAmount("");
    setEditingOtherId(null);
  };

  const handleCloseOtherPopup = () => {
    if (savingOther) return;
    setOtherPopupState(null);
    setOtherName("");
    setOtherAmount("");
    setEditingOtherId(null);
  };

  const activeOtherItems = useMemo(() => {
    if (!otherPopupState) return [];
    const fields = getFieldsForMonth(
      otherPopupState.monthKey,
      otherPopupState.billObj
    );
    return sanitizeOtherItems(fields.dOtherItems);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otherPopupState, savedByMonth, draftsByMonth]);

  const persistOtherItems = async (monthKey, billObj, nextItems) => {
    const sanitized = sanitizeOtherItems(nextItems);
    const total = sanitized.reduce((sum, item) => sum + toNum(item.amount), 0);
    const currentFields = getFieldsForMonth(monthKey, billObj);
    const nextFields = {
      ...currentFields,
      dOtherItems: sanitized,
      dOther: sanitized.length > 0 ? String(total) : "",
    };

    setDraftsByMonth((prev) => ({
      ...prev,
      [monthKey]: nextFields,
    }));

    if (!tenderId) {
      setDirtyMonths((prev) => ({ ...prev, [monthKey]: true }));
      return;
    }

    setSavingOther(true);
    try {
      const saved = await saveBillReportSheetRow(
        {
          tenderId,
          billingMonth: monthKey,
          fields: nextFields,
        },
        userProfile
      );
      setSavedSheetsState((prev) => {
        const list = [...(prev.list || [])];
        const idx = list.findIndex(
          (d) => (d.billingMonth || "DEFAULT") === monthKey
        );
        if (idx >= 0) {
          list[idx] = saved;
        } else {
          list.push(saved);
        }
        return { tenderId, list };
      });
      setDraftsByMonth((prev) => {
        const copy = { ...prev };
        delete copy[monthKey];
        return copy;
      });
      setDirtyMonths((prev) => ({ ...prev, [monthKey]: false }));
    } catch (err) {
      setDirtyMonths((prev) => ({ ...prev, [monthKey]: true }));
      toast.error(err?.message || "Failed to save Other item.");
    } finally {
      setSavingOther(false);
    }
  };

  const handleOtherSubmit = async (e) => {
    e.preventDefault();
    if (!otherPopupState) return;
    const trimmedName = otherName.trim();
    const numAmount = Number(otherAmount);
    if (!trimmedName) {
      toast.error("Please enter Name.");
      return;
    }
    if (otherAmount === "" || !Number.isFinite(numAmount) || numAmount < 0) {
      toast.error("Please enter a valid Amount.");
      return;
    }

    let nextItems;
    if (editingOtherId) {
      nextItems = activeOtherItems.map((it) =>
        it.id === editingOtherId
          ? { ...it, name: trimmedName, amount: numAmount }
          : it
      );
    } else {
      nextItems = [
        ...activeOtherItems,
        {
          id: `other_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: trimmedName,
          amount: numAmount,
        },
      ];
    }

    await persistOtherItems(
      otherPopupState.monthKey,
      otherPopupState.billObj,
      nextItems
    );
    setOtherName("");
    setOtherAmount("");
    setEditingOtherId(null);
    toast.success(editingOtherId ? "Other item updated." : "Other item added.");
  };

  const handleDeleteOtherItem = async (itemId) => {
    if (!otherPopupState) return;
    const nextItems = activeOtherItems.filter((it) => it.id !== itemId);
    await persistOtherItems(
      otherPopupState.monthKey,
      otherPopupState.billObj,
      nextItems
    );
    if (editingOtherId === itemId) {
      setEditingOtherId(null);
      setOtherName("");
      setOtherAmount("");
    }
    toast.success("Other item removed.");
  };

  const hasUnsaved = Object.values(dirtyMonths).some(Boolean);

  const handleSaveAll = async () => {
    const monthsToSave = rows.map((r) => r.monthKey);
    if (monthsToSave.length === 0) return;
    setSaving(true);
    try {
      const updatedDocs = [...(savedSheetsState.list || [])];
      for (const row of rows) {
        const saved = await saveBillReportSheetRow(
          {
            tenderId,
            billingMonth: row.monthKey,
            fields: row.fields,
          },
          userProfile
        );
        const existingIdx = updatedDocs.findIndex(
          (d) => (d.billingMonth || "DEFAULT") === row.monthKey
        );
        if (existingIdx >= 0) {
          updatedDocs[existingIdx] = saved;
        } else {
          updatedDocs.push(saved);
        }
      }
      setSavedSheetsState({ tenderId, list: updatedDocs });
      setDraftsByMonth({});
      setDirtyMonths({});
      toast.success("Bill report sheet details saved.");
    } catch (err) {
      toast.error(err?.message || "Failed to save bill report sheet.");
    } finally {
      setSaving(false);
    }
  };

  const getCellDisplayValue = (col, row, idx) => {
    if (col.kind === "SN") return idx + 1;
    if (col.kind === "RUN" || col.kind === "AUTO") return col.get(row, info) || "-";
    if (col.inputType === "otherItems") {
      const items = sanitizeOtherItems(row.fields.dOtherItems);
      const total = toNum(row.fields.dOther);
      if (items.length === 0) return formatNumCell(total);
      const breakdown = items
        .map((it) => `${it.name}: ${formatNumCell(it.amount)}`)
        .join(", ");
      return `${formatNumCell(total)} (${breakdown})`;
    }
    return row.fields[col.key] || "";
  };

  const handleExportExcel = () => {
    if (rows.length === 0) {
      toast.error("No rows available to export.");
      return;
    }
    const excelRows = rows.map((row, idx) => {
      const obj = {};
      schema.columns.forEach((col, cIdx) => {
        const colTitle = col.num ? `${col.num}. ${col.header}` : col.header;
        const uniqueKey = obj[colTitle] !== undefined ? `${colTitle} (${cIdx + 1})` : colTitle;
        obj[uniqueKey] = getCellDisplayValue(col, row, idx);
      });
      return obj;
    });
    const safeId = String(info.uniqueId || "tender").replace(/[^a-zA-Z0-9_-]/g, "_");
    exportRowsToExcel(
      excelRows,
      `bill-report-${activeSheet}-${safeId}.xlsx`,
      `Sheet ${activeSheet}`
    );
    toast.success(`${displaySheetTitle} exported.`);
  };

  const handlePrint = () => {
    if (typeof window === "undefined") return;
    const groupRowHtml = schema.groups
      ? `<tr>${schema.groups
          .map(
            (g) =>
              `<th colspan="${g.span}" style="text-align:center;font-weight:bold;border:1px solid #475569;padding:5px;background:#f1f5f9;">${escapeHtml(
                g.label
              )}</th>`
          )
          .join("")}</tr>`
      : "";
    const numRowHtml = `<tr>${schema.columns
      .map(
        (c) =>
          `<th style="background:#bbf7d0;border:1px solid #475569;padding:4px 6px;text-align:center;font-size:10px;">${escapeHtml(
            c.num
          )}</th>`
      )
      .join("")}</tr>`;
    const headRowHtml = `<tr>${schema.columns
      .map(
        (c) =>
          `<th style="background:#fdba74;border:1px solid #475569;padding:5px 7px;text-align:left;font-size:10px;">${escapeHtml(
            c.header
          )}</th>`
      )
      .join("")}</tr>`;
    const bodyHtml = rows
      .map(
        (row, idx) =>
          `<tr>${schema.columns
            .map(
              (col) => {
                const autoStyle =
                  col.kind === "AUTO"
                    ? "background:#dcfce7;font-weight:bold;color:#065f46;"
                    : "";
                return `<td style="border:1px solid #94a3b8;padding:5px 7px;font-size:11px;${autoStyle}">${escapeHtml(
                  getCellDisplayValue(col, row, idx) || "-"
                )}</td>`;
              }
            )
            .join("")}</tr>`
      )
      .join("");

    const win = window.open("", "_blank", "width=1100,height=720");
    if (!win) {
      window.print();
      return;
    }
    win.document.write(`<!DOCTYPE html>
      <html>
        <head>
          <title>${escapeHtml(displaySheetTitle)} - ${escapeHtml(info.uniqueId)}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 18px; color: #0f172a; font-size: 11px; }
            .title { background: #fef08a; border: 1px solid #475569; padding: 7px; text-align: center; font-weight: bold; font-size: 13px; }
            .meta { margin: 8px 0 12px; color: #475569; font-size: 11px; }
            table { width: 100%; border-collapse: collapse; }
          </style>
        </head>
        <body>
          <div class="title">${escapeHtml(displaySheetTitle)}</div>
          <div class="meta">Tender: <strong>${escapeHtml(info.uniqueId)}</strong> (${escapeHtml(
            info.tenderNumber
          )}) • Firm: ${escapeHtml(info.firmName)} • Printed: ${escapeHtml(
            formatDate(getTodayISO())
          )}</div>
          <table>
            <thead>${groupRowHtml}${numRowHtml}${headRowHtml}</thead>
            <tbody>${bodyHtml}</tbody>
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
      title={`Ready Bill Report — ${info.uniqueId}`}
      subtitle={`Tender No: ${info.tenderNumber} • Dept: ${info.departmentName} • Work Type: ${info.workTypeName}`}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving || loading}
              onClick={handleSaveAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0b6e4f] hover:bg-[#08523b] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Saving..." : hasUnsaved ? "Save Changes*" : "Save Sheet"}
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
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
              Print Sheet
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer"
          >
            Close
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
        {/* Top Controls: Sheet Switcher Dropdown + Month Selector + Legend */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
          <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto min-w-0">
            <div className="w-full sm:w-auto min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                Report Menu (5 Files)
              </label>
              <select
                value={activeSheet}
                onChange={(e) => setActiveSheet(e.target.value)}
                className="w-full sm:w-auto max-w-full px-2.5 py-1.5 text-xs font-bold text-[#063b2b] bg-white border-2 border-[#0b6e4f] rounded-lg focus:outline-none cursor-pointer"
              >
                {BILL_REPORT_MENU_ITEMS.map((item) => {
                  const baseLabel = replaceMonthPlaceholder(item.menuLabel, activeMonthLabel);
                  const isItemDone =
                    (item.id === "A" && allVisibleCompleted) ||
                    (item.id === "B" &&
                      rows.length > 0 &&
                      billCompletedRowsCount === rows.length) ||
                    (item.id === "C" && allPfEsicCompleted) ||
                    (item.id !== "A" &&
                      item.id !== "B" &&
                      item.id !== "C" &&
                      modalProgressMap[item.id]?.completed);
                  const suffix = isItemDone ? " [Completed]" : "";
                  return (
                    <option key={item.id} value={item.id}>
                      {baseLabel}
                      {suffix}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                Billing Month (From Tender Run)
              </label>
              <div className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-[#0b6e4f]" />
                <select
                  value={selectedMonth === "ALL" ? "ALL" : effectiveSelectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f] cursor-pointer"
                >
                  {monthEntries.map((m) => (
                    <option key={m.monthKey} value={m.monthKey}>
                      {m.monthLabel}
                    </option>
                  ))}
                  {monthEntries.length > 1 && (
                    <option value="ALL">
                      All Months ({monthEntries.length})
                    </option>
                  )}
                </select>
              </div>
            </div>
          </div>

          <div className="flex items-center">
            {activeSheetCompleted ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#dcfce7] text-[#065f46] border border-emerald-300 text-xs font-bold">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                {`${activeSheet} File: Completed`}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">
                {activeSheet === "B"
                  ? selectedMonth === "ALL" && rows.length > 1
                    ? `B File: ${billCompletedRowsCount}/${rows.length} Completed`
                    : "B File: Pending (Fill Receive Cheque)"
                  : activeSheet === "A"
                  ? selectedMonth === "ALL" && rows.length > 1
                    ? `A File: ${completedRowsCount}/${rows.length} Completed`
                    : "A File: Pending (Fill This Month Salary)"
                  : activeSheet === "C"
                  ? selectedMonth === "ALL" && rows.length > 1
                    ? `C File: ${pfEsicCompletedRowsCount}/${rows.length} Completed`
                    : `C File: ${activeSheetProgress.percent}% (Fill PF & ESIC Amount)`
                  : `${activeSheet} File: ${activeSheetProgress.percent}% Complete`}
              </span>
            )}
          </div>
        </div>

        {/* 5-Sheet Live Progress Bar Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {BILL_REPORT_MENU_ITEMS.map((item) => {
            const prog = modalProgressMap[item.id] || {
              filled: 0,
              total: 1,
              percent: 0,
              completed: false,
            };
            const isActive = activeSheet === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSheet(item.id)}
                className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                  isActive
                    ? "border-[#0b6e4f] bg-emerald-50/80"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[10.5px] font-bold text-slate-800">
                  <span className="truncate">{item.id} File</span>
                  <span
                    className={
                      prog.completed
                        ? "text-[#065f46]"
                        : prog.percent > 0
                        ? "text-amber-700"
                        : "text-slate-400"
                    }
                  >
                    {prog.percent}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden mt-1.5">
                  <div
                    className={`h-full rounded-full transition-all ${
                      prog.completed
                        ? "bg-[#0b6e4f]"
                        : prog.percent > 0
                        ? "bg-amber-500"
                        : "bg-slate-200"
                    }`}
                    style={{ width: `${prog.percent}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        {/* Spreadsheet Grid */}
        {loading ? (
          <LoadingSpinner label="Loading sheet data..." />
        ) : (
          <div className="border-[1.5px] border-slate-700 rounded-lg overflow-hidden bg-white shadow-xs">
            <div className="bg-[#fef08a] border-b border-slate-700 px-3 py-2 text-center text-xs font-extrabold tracking-wide text-slate-950 uppercase">
              {displaySheetTitle}
            </div>
            <div className="overflow-x-auto max-h-[380px]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10">
                  {schema.groups && (
                    <tr>
                      {schema.groups.map((grp) => (
                        <th
                          key={grp.label}
                          colSpan={grp.span}
                          className={`py-1.5 px-2 text-center text-[11px] font-bold border-b border-r border-slate-600 last:border-r-0 ${grp.cls}`}
                        >
                          {grp.label}
                        </th>
                      ))}
                    </tr>
                  )}
                  <tr className="bg-[#bbf7d0] text-slate-900 text-[10.5px] font-bold text-center">
                    {schema.columns.map((col, cIdx) => (
                      <th
                        key={`n-${cIdx}`}
                        className="py-1 px-2 border-b border-r border-slate-600 last:border-r-0 text-center whitespace-nowrap"
                      >
                        {col.num}
                      </th>
                    ))}
                  </tr>
                  <tr className="bg-[#fdba74] text-slate-950 text-[11px] font-bold">
                    {schema.columns.map((col, cIdx) => (
                      <th
                        key={`h-${cIdx}`}
                        className="py-2 px-2.5 border-b border-r border-slate-600 last:border-r-0 whitespace-nowrap"
                      >
                        {col.header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, idx) => (
                    <tr
                      key={row.monthKey}
                      className={idx % 2 === 0 ? "bg-white" : "bg-slate-50/70"}
                    >
                      {schema.columns.map((col, cIdx) => {
                        if (col.kind === "SN") {
                          return (
                            <td
                              key={`c-${cIdx}`}
                              className="py-2 px-2 border-b border-r border-slate-300 text-center font-bold text-slate-700"
                            >
                              {idx + 1}
                            </td>
                          );
                        }
                        if (col.kind === "RUN") {
                          return (
                            <td
                              key={`c-${cIdx}`}
                              className="py-2 px-2.5 border-b border-r border-slate-300 bg-[#ede9fe]/65 font-semibold text-slate-900 whitespace-nowrap"
                            >
                              {col.get(row, info) || "-"}
                            </td>
                          );
                        }
                        if (col.kind === "AUTO") {
                          return (
                            <td
                              key={`c-${cIdx}`}
                              className="py-2 px-2.5 border-b border-r border-slate-300 last:border-r-0 bg-[#dcfce7] font-bold text-[#065f46] whitespace-nowrap"
                            >
                              {col.get(row, info)}
                            </td>
                          );
                        }
                        const billObj =
                          tenderBills.find((b) => (b.billingMonth || "DEFAULT") === row.monthKey) ||
                          null;
                        const val = row.fields[col.key] ?? "";
                        return (
                          <td
                            key={`c-${cIdx}`}
                            className="py-1.5 px-1.5 border-b border-r border-slate-300 last:border-r-0 min-w-[115px]"
                          >
                            {col.inputType === "otherItems" ? (
                              (() => {
                                const otherItems = sanitizeOtherItems(
                                  row.fields.dOtherItems
                                );
                                const otherTotal =
                                  otherItems.length > 0
                                    ? otherItems.reduce(
                                        (s, it) => s + toNum(it.amount),
                                        0
                                      )
                                    : toNum(val);
                                return (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleOpenOtherPopup(row, billObj)
                                    }
                                    className={`w-full text-left px-2 py-1 rounded border text-xs transition-colors cursor-pointer ${
                                      otherTotal > 0 || otherItems.length > 0
                                        ? "bg-[#dcfce7] border-emerald-400 text-[#065f46] hover:bg-emerald-100"
                                        : "bg-white border-slate-300 text-slate-700 hover:border-[#0b6e4f] hover:bg-emerald-50/50"
                                    }`}
                                    title="Click to add Name & Amount in Other"
                                  >
                                    <div className="flex items-center justify-between gap-1 font-bold">
                                      <span>₹{formatNumCell(otherTotal)}</span>
                                      <Plus className="h-3 w-3 shrink-0 text-[#0b6e4f]" />
                                    </div>
                                    {otherItems.length > 0 ? (
                                      <div className="mt-1 space-y-0.5 max-w-[180px]">
                                        {otherItems.map((it) => (
                                          <div
                                            key={it.id}
                                            className="text-[10px] font-medium text-slate-700 truncate"
                                          >
                                            {it.name}: ₹{formatNumCell(it.amount)}
                                          </div>
                                        ))}
                                      </div>
                                    ) : (
                                      <div className="text-[10px] text-slate-500">
                                        Add Name &amp; Amt
                                      </div>
                                    )}
                                  </button>
                                );
                              })()
                            ) : col.inputType === "b2b" ? (
                              <select
                                value={val}
                                onChange={(e) =>
                                  handleFieldChange(
                                    row.monthKey,
                                    col.key,
                                    e.target.value,
                                    billObj
                                  )
                                }
                                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#0b6e4f]"
                              >
                                <option value="">Select</option>
                                <option value="B2B">B2B</option>
                                <option value="B2C">B2C</option>
                              </select>
                            ) : (
                              <input
                                type={col.inputType || "text"}
                                value={val}
                                placeholder={
                                  col.inputType === "number"
                                    ? "0"
                                    : col.inputType === "text"
                                    ? "Enter..."
                                    : ""
                                }
                                onChange={(e) =>
                                  handleFieldChange(
                                    row.monthKey,
                                    col.key,
                                    e.target.value,
                                    billObj
                                  )
                                }
                                className={`w-full px-2 py-1 text-xs border rounded text-slate-900 focus:outline-none focus:border-[#0b6e4f] ${
                                  (col.key === "aThisMonthSalary" &&
                                    isAttendanceSheetCompleted(row.fields)) ||
                                  (col.key === "bReceiveCheque" &&
                                    isBillSheetCompleted(row.fields)) ||
                                  ((col.key === "cPfAmount" || col.key === "cEsicAmount") &&
                                    isPositiveFilled(row.fields, col.key))
                                    ? "bg-[#dcfce7] border-emerald-400 font-bold text-[#065f46]"
                                    : "border-slate-300 bg-white"
                                }`}
                              />
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Nested Popup Modal for Sheet D Column 16 (Other): Name & Amount */}
        {otherPopupState && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/55 backdrop-blur-[1px] p-4 overflow-y-auto">
            <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 shadow-2xl my-auto flex flex-col max-h-[85vh]">
              <div className="flex items-start justify-between px-5 py-3.5 border-b border-slate-200">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Other Details ({otherPopupState.monthLabel})
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Name aur Amount add karein — save hone ke baad Other column me show hoga
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingOther}
                  onClick={handleCloseOtherPopup}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100"
                  aria-label="Close Other popup"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto flex-1">
                <form
                  onSubmit={handleOtherSubmit}
                  className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Name <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={otherName}
                        onChange={(e) => setOtherName(e.target.value)}
                        placeholder="e.g. Fuel, Transport, Misc"
                        required
                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-[#0b6e4f]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Amount (₹) <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={otherAmount}
                        onChange={(e) => setOtherAmount(e.target.value)}
                        placeholder="0"
                        required
                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-[#0b6e4f]"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    {editingOtherId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingOtherId(null);
                          setOtherName("");
                          setOtherAmount("");
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={savingOther}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0b6e4f] hover:bg-[#08523b] text-white text-xs font-bold rounded-lg transition-colors disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>
                        {savingOther
                          ? "Saving..."
                          : editingOtherId
                          ? "Update"
                          : "Add"}
                      </span>
                    </button>
                  </div>
                </form>

                {activeOtherItems.length === 0 ? (
                  <div className="border border-dashed border-slate-300 rounded-lg p-5 text-center text-xs text-slate-500 bg-slate-50">
                    Abhi koi Other item add nahi hai. Upar Name aur Amount bhar kar Add karein.
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-2.5 text-center w-12">SN</th>
                          <th className="py-2 px-2.5 text-left">Name</th>
                          <th className="py-2 px-2.5 text-right">Amount</th>
                          <th className="py-2 px-2.5 text-right w-20">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {activeOtherItems.map((it, idx) => (
                          <tr key={it.id} className="hover:bg-slate-50">
                            <td className="py-2 px-2.5 text-center text-slate-500 font-semibold">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-2.5 font-semibold text-slate-900">
                              {it.name}
                            </td>
                            <td className="py-2 px-2.5 text-right font-bold text-[#065f46]">
                              ₹{formatNumCell(it.amount)}
                            </td>
                            <td className="py-2 px-2.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingOtherId(it.id);
                                    setOtherName(it.name);
                                    setOtherAmount(String(it.amount));
                                  }}
                                  className="p-1 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded"
                                  title="Edit"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={savingOther}
                                  onClick={() => handleDeleteOtherItem(it.id)}
                                  className="p-1 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded disabled:opacity-50"
                                  title="Delete"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-[#dcfce7] border-t border-emerald-300 font-bold text-[#065f46]">
                        <tr>
                          <td colSpan={2} className="py-2 px-2.5 text-right">
                            Total Other Amount
                          </td>
                          <td className="py-2 px-2.5 text-right">
                            ₹
                            {formatNumCell(
                              activeOtherItems.reduce(
                                (s, it) => s + toNum(it.amount),
                                0
                              )
                            )}
                          </td>
                          <td></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>

              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 rounded-b-xl flex justify-end">
                <button
                  type="button"
                  disabled={savingOther}
                  onClick={handleCloseOtherPopup}
                  className="px-4 py-1.5 bg-[#0b6e4f] hover:bg-[#08523b] text-white text-xs font-semibold rounded-lg"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/**
 * Outer wrapper mounting the inner sheet editor freshly on open so state resets cleanly.
 */
export function TenderBillReportModal({
  isOpen,
  onClose,
  tenderId,
  tenderInfo = null,
  bills = null,
  initialSheet = "A",
  defaultMonth = "",
}) {
  if (!isOpen || !tenderId) return null;
  return (
    <TenderBillReportInner
      key={`${tenderId}_${initialSheet}_${defaultMonth}`}
      onClose={onClose}
      tenderId={tenderId}
      tenderInfo={tenderInfo}
      bills={bills}
      initialSheet={initialSheet}
      defaultMonth={defaultMonth}
    />
  );
}

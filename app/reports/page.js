"use client";

import { useState, useEffect, useMemo } from "react";
import { BarChart3, Download, Printer, FilterX } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { EmptyState } from "@/components/common/EmptyState";
import {
  Pagination,
  PageSizeSelect,
  resolvePageSize,
} from "@/components/common/Pagination";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { useMasters } from "@/hooks/useMasters";
import {
  TENDER_STATUS,
  TENDER_STATUS_LABELS,
  BILL_STATUS,
  BILL_STATUS_LABELS,
  EMD_STATUS,
  EMD_STATUS_LABELS,
  USER_ROLES,
} from "@/constants/tenderConstants";
import { getAllTenders } from "@/services/tenderService";
import { getAllBillingRecords } from "@/services/billingService";
import { getAllEmdRecords } from "@/services/emdService";
import { recordMatchesPartner } from "@/services/partnerService";
import { exportRowsToExcel } from "@/utils/excelExport";
import { formatCurrency } from "@/utils/formatters";

const REPORT_TYPES = [
  { id: "ALL_TENDERS", label: "1. All Tender Report" },
  { id: "MONTH_WISE", label: "2. Month-wise Tender Report" },
  { id: "FIRM_WISE", label: "3. Firm-wise Tender Report" },
  { id: "PARTNER_WISE", label: "4. Partner-wise Tender Report" },
  { id: "DEPT_WISE", label: "5. Department-wise Tender Report" },
  { id: "TENDER_READY", label: "6. Tender Ready Report" },
  { id: "TENDER_FILL", label: "7. Tender Fill Report" },
  { id: "TENDER_RECEIVE", label: "8. Tender Run Report" },
  { id: "TENDER_NOT_RECEIVE", label: "9. Tender Fight (Not Award) Report" },
  { id: "BILL_PENDING", label: "10. Bill Pending Report" },
  { id: "BILL_RECEIVED", label: "11. Bill Received Report" },
  { id: "EMD_PENDING", label: "12. EMD Pending Report" },
  { id: "EMD_RECEIVED", label: "13. EMD Received Report" },
  { id: "TENDER_VALUE_SUMMARY", label: "14. Tender Value Summary" },
  { id: "EMD_SUMMARY", label: "15. EMD Summary" },
  { id: "BILL_COLLECTION_SUMMARY", label: "16. Bill Collection Summary" },
];

export default function ReportsPage() {
  const { userProfile } = useAuth();
  const toast = useToast();
  const { firms, partners, departments } = useMasters({ activeOnly: false });

  const [reportType, setReportType] = useState("ALL_TENDERS");
  const [tenders, setTenders] = useState([]);
  const [bills, setBills] = useState([]);
  const [emds, setEmds] = useState([]);
  const [loading, setLoading] = useState(true);

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [firmFilter, setFirmFilter] = useState("");
  const [partnerFilter, setPartnerFilter] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    if (!userProfile) return;
    Promise.all([getAllTenders(), getAllBillingRecords(), getAllEmdRecords()])
      .then(([t, b, e]) => {
        setTenders(t);
        setBills(b);
        setEmds(e);
      })
      .catch((err) => toast.error(err?.message || "Failed to load report data."))
      .finally(() => setLoading(false));
  }, [userProfile, toast]);

  const reportData = useMemo(() => {
    const filterItem = (item, dateField) => {
      if (firmFilter && item.firmId !== firmFilter) return false;
      if (partnerFilter && !recordMatchesPartner(item, partnerFilter)) return false;
      if (deptFilter && item.departmentId !== deptFilter) return false;
      if (statusFilter && item.status !== statusFilter) return false;
      const d = item[dateField] || "";
      if (startDate && (!d || d < startDate)) return false;
      if (endDate && (!d || d > endDate)) return false;
      return true;
    };

    const fTenders = tenders.filter((t) => filterItem(t, "tenderStartDate"));
    const fBills = bills.filter((b) =>
      filterItem(b, b.departmentSendDate ? "departmentSendDate" : "workOrderDate")
    );
    const fEmds = emds.filter((e) =>
      filterItem(e, e.receivedDate ? "receivedDate" : "applicationDate")
    );

    const mapTenderRows = (list) =>
      list.map((t, i) => ({
        "SN": i + 1,
        "Unique ID": t.uniqueId,
        "Tender No": t.tenderNumber,
        "Firm": t.firmName,
        "Partner": t.partnerName || "-",
        "Department": t.departmentName,
        "Work Type": t.workTypeName,
        "Location": t.location,
        "EMD Amount": Number(t.emdAmount || 0),
        "Tender Value": Number(t.tenderValue || 0),
        "Start Date": t.tenderStartDate || "-",
        "End Date": t.tenderEndDate || "-",
        "Status": TENDER_STATUS_LABELS[t.status] || t.status,
      }));

    const groupSummary = (list, keyFn, labelName) => {
      const map = {};
      list.forEach((t) => {
        const key = keyFn(t) || "Unassigned";
        if (!map[key]) {
          map[key] = {
            [labelName]: key,
            "Total Tenders": 0,
            "Awarded": 0,
            "Not Received": 0,
            "Total EMD": 0,
            "Total Tender Value": 0,
          };
        }
        map[key]["Total Tenders"] += 1;
        if (t.status === TENDER_STATUS.TENDER_RECEIVE_RUN) map[key]["Awarded"] += 1;
        if (t.status === TENDER_STATUS.TENDER_NOT_RECEIVE) map[key]["Not Received"] += 1;
        map[key]["Total EMD"] += Number(t.emdAmount || 0);
        map[key]["Total Tender Value"] += Number(t.tenderValue || 0);
      });
      return Object.values(map);
    };

    switch (reportType) {
      case "ALL_TENDERS":
        return mapTenderRows(fTenders);
      case "MONTH_WISE":
        return groupSummary(
          fTenders,
          (t) => (t.tenderStartDate || "").slice(0, 7) || "Unknown",
          "Month"
        );
      case "FIRM_WISE":
        return groupSummary(fTenders, (t) => t.firmName, "Firm Name");
      case "PARTNER_WISE":
        return groupSummary(
          fTenders,
          (t) => t.partnerName || "Direct / None",
          "Partner Name"
        );
      case "DEPT_WISE":
        return groupSummary(fTenders, (t) => t.departmentName, "Department");
      case "TENDER_READY":
        return mapTenderRows(
          fTenders.filter((t) => t.status === TENDER_STATUS.TENDER_READY)
        );
      case "TENDER_FILL":
        return mapTenderRows(
          fTenders.filter((t) => t.status === TENDER_STATUS.TENDER_FILL)
        );
      case "TENDER_RECEIVE":
        return mapTenderRows(
          fTenders.filter((t) => t.status === TENDER_STATUS.TENDER_RECEIVE_RUN)
        );
      case "TENDER_NOT_RECEIVE":
        return mapTenderRows(
          fTenders.filter((t) => t.status === TENDER_STATUS.TENDER_NOT_RECEIVE)
        );
      case "BILL_PENDING":
        return fBills
          .filter((b) => b.status !== BILL_STATUS.BILL_RECEIVED)
          .map((b, i) => ({
            "SN": i + 1,
            "Tender ID": b.tenderUniqueId,
            "Tender No": b.tenderNumber,
            "Firm": b.firmName,
            "Department": b.departmentName,
            "Billing Month": b.billingMonthLabel,
            "WO Number": b.workOrderNumber || "-",
            "Bill Number": b.billNumber || "-",
            "Bill Amount": Number(b.billAmount || 0),
            "Status": BILL_STATUS_LABELS[b.status] || b.status,
          }));
      case "BILL_RECEIVED":
        return fBills
          .filter((b) => b.status === BILL_STATUS.BILL_RECEIVED)
          .map((b, i) => ({
            "SN": i + 1,
            "Tender ID": b.tenderUniqueId,
            "Firm": b.firmName,
            "Department": b.departmentName,
            "Billing Month": b.billingMonthLabel,
            "Bill Number": b.billNumber || "-",
            "Bill Amount": Number(b.billAmount || 0),
            "Received Amount": Number(b.receivedAmount || 0),
            "Remaining Balance": Number(b.remainingAmount || 0),
            "Last Received Date": b.lastReceivedDate || "-",
            "Ref Number": b.paymentRefNumber || "-",
          }));
      case "EMD_PENDING":
        return fEmds
          .filter((e) => e.status !== EMD_STATUS.EMD_RECEIVED)
          .map((e, i) => ({
            "SN": i + 1,
            "Tender ID": e.tenderUniqueId,
            "Tender No": e.tenderNumber,
            "Firm": e.firmName,
            "Department": e.departmentName,
            "EMD Amount": Number(e.emdAmount || 0),
            "App Date": e.applicationDate || "-",
            "App Ref": e.applicationRefNumber || "-",
            "Status": EMD_STATUS_LABELS[e.status] || e.status,
          }));
      case "EMD_RECEIVED":
        return fEmds
          .filter((e) => e.status === EMD_STATUS.EMD_RECEIVED)
          .map((e, i) => ({
            "SN": i + 1,
            "Tender ID": e.tenderUniqueId,
            "Tender No": e.tenderNumber,
            "Firm": e.firmName,
            "Department": e.departmentName,
            "EMD Amount": Number(e.emdAmount || 0),
            "Received Amount": Number(e.receivedAmount || 0),
            "Received Date": e.receivedDate || "-",
            "Payment Ref": e.paymentRefNumber || "-",
          }));
      case "TENDER_VALUE_SUMMARY":
        return Object.values(TENDER_STATUS).map((st) => {
          const subset = fTenders.filter((t) => t.status === st);
          return {
            "Stage": TENDER_STATUS_LABELS[st],
            "Tender Count": subset.length,
            "Total Tender Value": subset.reduce(
              (s, t) => s + Number(t.tenderValue || 0),
              0
            ),
            "Total EMD Value": subset.reduce(
              (s, t) => s + Number(t.emdAmount || 0),
              0
            ),
          };
        });
      case "EMD_SUMMARY":
        return Object.values(EMD_STATUS).map((st) => {
          const subset = fEmds.filter((e) => e.status === st);
          return {
            "EMD Stage": EMD_STATUS_LABELS[st],
            "Record Count": subset.length,
            "EMD Amount": subset.reduce((s, e) => s + Number(e.emdAmount || 0), 0),
            "Received Amount": subset.reduce(
              (s, e) => s + Number(e.receivedAmount || 0),
              0
            ),
          };
        });
      case "BILL_COLLECTION_SUMMARY":
        return Object.values(BILL_STATUS).map((st) => {
          const subset = fBills.filter((b) => b.status === st);
          return {
            "Billing Stage": BILL_STATUS_LABELS[st],
            "Bill Count": subset.length,
            "Total Billed": subset.reduce((s, b) => s + Number(b.billAmount || 0), 0),
            "Total Collected": subset.reduce(
              (s, b) => s + Number(b.receivedAmount || 0),
              0
            ),
            "Total Balance": subset.reduce(
              (s, b) => s + Number(b.remainingAmount || 0),
              0
            ),
          };
        });
      default:
        return [];
    }
  }, [
    reportType,
    tenders,
    bills,
    emds,
    firmFilter,
    partnerFilter,
    deptFilter,
    statusFilter,
    startDate,
    endDate,
  ]);

  const columns = reportData.length > 0 ? Object.keys(reportData[0]) : [];
  const effectivePageSize = resolvePageSize(pageSize, reportData.length);
  const paginated = reportData.slice(
    (page - 1) * effectivePageSize,
    page * effectivePageSize
  );

  const handleExport = () => {
    try {
      const label =
        REPORT_TYPES.find((r) => r.id === reportType)?.label.replace(/^\d+\.\s*/, "") ||
        "Report";
      const safeFile = `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.xlsx`;
      exportRowsToExcel(reportData, safeFile, label);
      toast.success(`Exported ${reportData.length} rows to ${safeFile}`);
    } catch (err) {
      toast.error(err?.message || "Export failed.");
    }
  };

  const resetFilters = () => {
    setStartDate("");
    setEndDate("");
    setFirmFilter("");
    setPartnerFilter("");
    setDeptFilter("");
    setStatusFilter("");
    setPage(1);
  };

  const formatCell = (col, val) => {
    if (
      typeof val === "number" &&
      (col.includes("Amount") ||
        col.includes("Value") ||
        col.includes("EMD") ||
        col.includes("Billed") ||
        col.includes("Collected") ||
        col.includes("Balance"))
    ) {
      return formatCurrency(val);
    }
    return String(val ?? "-");
  };

  return (
    <DashboardShell allowedRoles={[USER_ROLES.ADMIN, USER_ROLES.MANAGER]}>
      <div className="space-y-5">
        <div className="flex items-center justify-end gap-2 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg"
          >
            <Printer className="h-4 w-4" />
            Print
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={reportData.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-lg shadow-xs disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Export Excel (.xlsx)
          </button>
        </div>

        {/* Report Selector & Filters */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3 no-print">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Select Report Type
              </label>
              <select
                value={reportType}
                onChange={(e) => {
                  setReportType(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
              >
                {REPORT_TYPES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                End Date
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>

            <select
              value={firmFilter}
              onChange={(e) => {
                setFirmFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">All Firms</option>
              {firms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.firmName}
                </option>
              ))}
            </select>

            <select
              value={partnerFilter}
              onChange={(e) => {
                setPartnerFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">All Partners</option>
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.partnerName}
                </option>
              ))}
            </select>

            <select
              value={deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.departmentName}
                </option>
              ))}
            </select>

            <div className="flex gap-2">
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">All Statuses</option>
                {Object.entries(TENDER_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={resetFilters}
                className="px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-600"
                title="Reset Filters"
              >
                <FilterX className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Report Table */}
        {loading ? (
          <LoadingSpinner label="Generating report..." />
        ) : reportData.length === 0 ? (
          <EmptyState
            icon={BarChart3}
            title="No records match this report"
            description="Adjust your filters or select another report category."
          />
        ) : (
          <div className="ledger-table-wrap">
            <div className="px-4 py-2.5 border-b border-slate-300 bg-[#063b2b] text-white flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold tracking-wide">
                {REPORT_TYPES.find((r) => r.id === reportType)?.label}
              </h2>
              <div className="flex items-center gap-3">
                <PageSizeSelect
                  value={pageSize}
                  onChange={(nextSize) => {
                    setPageSize(nextSize);
                    setPage(1);
                  }}
                  label="Show:"
                  suffix=""
                  className="text-emerald-100!"
                />
                <span className="text-xs text-emerald-100 font-medium">
                  {reportData.length} row(s)
                </span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="ledger-table">
                <thead>
                  <tr className="ledger-num-row">
                    {columns.map((col, i) => (
                      <th key={col}>{i === 0 && col === "SN" ? "S.No" : i + (columns[0] === "SN" ? 0 : 1)}</th>
                    ))}
                  </tr>
                  <tr className="ledger-head-row">
                    {columns.map((col) => (
                      <th key={col}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((row, idx) => (
                    <tr key={idx}>
                      {columns.map((col) => (
                        <td
                          key={col}
                          className="whitespace-nowrap"
                        >
                          {formatCell(col, row[col])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={page}
              totalItems={reportData.length}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          </div>
        )}
      </div>
    </DashboardShell>
  );
}

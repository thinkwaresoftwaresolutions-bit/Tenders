"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  ClipboardCheck,
  Search,
  Eye,
  AlertTriangle,
  Clock,
  ArrowRight,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  useHubContext,
  matchesHubContext,
} from "@/components/layout/PageContextBar";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Pagination, resolvePageSize } from "@/components/common/Pagination";
import {
  TenderBillReportButton,
  TenderBillReportModal,
} from "@/components/common/TenderBillReportModal";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { useMasters } from "@/hooks/useMasters";
import { TENDER_STATUS } from "@/constants/tenderConstants";
import {
  subscribeToTenders,
  filterTendersForUser,
  bulkMoveToFill,
} from "@/services/tenderService";
import {
  formatCurrency,
  formatDate,
  getDaysRemaining,
  getTodayISO,
} from "@/utils/formatters";

export default function TenderReadyPage() {
  const { userProfile } = useAuth();
  const toast = useToast();
  const hubContext = useHubContext();
  const { firms, departments } = useMasters({ activeOnly: false });

  const [tenders, setTenders] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [firmFilter, setFirmFilter] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [deadlineFilter, setDeadlineFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [selectedIds, setSelectedIds] = useState([]);
  const [reportTender, setReportTender] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!userProfile) return;
    const unsub = subscribeToTenders((list) => {
      setTenders(filterTendersForUser(list, userProfile));
      setLoading(false);
    }, TENDER_STATUS.TENDER_READY);
    return () => unsub();
  }, [userProfile]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenders.filter((t) => {
      if (!matchesHubContext(t, hubContext)) return false;
      if (
        q &&
        !(t.uniqueId || "").toLowerCase().includes(q) &&
        !(t.tenderNumber || "").toLowerCase().includes(q) &&
        !(t.location || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      if (firmFilter && t.firmId !== firmFilter) return false;
      if (deptFilter && t.departmentId !== deptFilter) return false;

      const days = getDaysRemaining(t.tenderEndDate);
      if (deadlineFilter === "OVERDUE" && !(days !== null && days < 0)) return false;
      if (deadlineFilter === "URGENT" && !(days !== null && days >= 0 && days <= 5))
        return false;
      return true;
    });
  }, [tenders, hubContext, search, firmFilter, deptFilter, deadlineFilter]);

  const effectivePageSize = resolvePageSize(pageSize, filtered.length);
  const paginated = filtered.slice(
    (page - 1) * effectivePageSize,
    page * effectivePageSize
  );

  const allVisibleSelected =
    paginated.length > 0 && paginated.every((t) => selectedIds.includes(t.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(paginated.map((t) => t.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...paginated.map((t) => t.id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const toggleRow = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleDirectMoveToFill = async () => {
    const selectedTenders = tenders.filter((t) => selectedIds.includes(t.id));
    if (selectedTenders.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }

    setSubmitting(true);
    try {
      const count = await bulkMoveToFill(
        selectedTenders,
        { fillingDate: getTodayISO(), remarks: "" },
        userProfile
      );
      toast.success(`${count} tender(s) moved to Tender Fill.`);
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to move tenders.");
    } finally {
      setSubmitting(false);
    }
  };

  const renderDaysBadge = (endDate) => {
    const days = getDaysRemaining(endDate);
    if (days === null) return <span className="text-slate-400">-</span>;
    if (days < 0) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
          <AlertTriangle className="h-3 w-3" />
          Overdue ({Math.abs(days)}d)
        </span>
      );
    }
    if (days <= 5) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
          <Clock className="h-3 w-3" />
          {days === 0 ? "Closes Today" : `${days}d left`}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
        {days}d left
      </span>
    );
  };

  return (
    <DashboardShell>
      <div className="space-y-5">
        {/* Filters */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search ID, Tender No, Location..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
          <select
            value={firmFilter}
            onChange={(e) => {
              setFirmFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
          >
            <option value="">All Firms</option>
            {firms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.firmName}
              </option>
            ))}
          </select>
          <select
            value={deptFilter}
            onChange={(e) => {
              setDeptFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.departmentName}
              </option>
            ))}
          </select>
          <select
            value={deadlineFilter}
            onChange={(e) => {
              setDeadlineFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
          >
            <option value="ALL">All Deadlines</option>
            <option value="URGENT">Closing in 5 Days</option>
            <option value="OVERDUE">Overdue Tenders</option>
          </select>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading ready tenders..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="No tenders in Ready For Action"
            description="Move tenders from Tender Search to prepare them for submission."
          />
        ) : (
          <div className="ledger-table-wrap">
            <div className="overflow-x-auto">
              <table className="ledger-table">
                <thead>
                  <tr className="ledger-num-row">
                    <th className="w-10">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAll}
                        className="rounded border-slate-500 text-[#0b6e4f]"
                      />
                    </th>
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
                    <th></th>
                    <th>SN</th>
                    <th>Unique ID</th>
                    <th>Tender No.</th>
                    <th>Firm &amp; Partner</th>
                    <th>Location, Dept &amp; Work Type</th>
                    <th className="text-right">EMD</th>
                    <th className="text-right">Tender Value</th>
                    <th>Ready &amp; End Date</th>
                    <th>Days Remaining</th>
                    <th>Remarks</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td></td>
                    <td>TOTAL</td>
                    <td colSpan={4}>
                      {filtered.length} Tender(s) Ready
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(filtered.reduce((s, x) => s + Number(x.emdAmount || 0), 0))}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(filtered.reduce((s, x) => s + Number(x.tenderValue || 0), 0))}
                    </td>
                    <td colSpan={4} className="text-center">-</td>
                  </tr>
                  {paginated.map((t, idx) => {
                    return (
                      <tr key={t.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(t.id)}
                            onChange={() => toggleRow(t.id)}
                            className="rounded border-slate-300 text-[#0b6e4f]"
                          />
                        </td>
                        <td className="text-slate-500 font-semibold text-center">
                          {filtered.length - ((page - 1) * effectivePageSize + idx)}
                        </td>
                        <td className="font-mono font-semibold text-[#0b6e4f] whitespace-nowrap">
                          <Link href={`/tenders?id=${t.id}`} className="hover:underline">
                            {t.uniqueId}
                          </Link>
                        </td>
                        <td className="font-medium text-slate-900 whitespace-nowrap">
                          {t.tenderNumber}
                        </td>
                        <td>
                          <div className="font-semibold text-slate-900">{t.firmName}</div>
                          <div className="text-[11px] text-slate-500">
                            {t.partnerName || "Direct"}
                          </div>
                        </td>
                        <td>
                          <div className="font-semibold text-slate-900">{t.departmentName}</div>
                          <div className="text-[11px] text-[#0b6e4f] font-medium">
                            {t.workTypeName || "-"}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Loc: {t.location}
                          </div>
                        </td>
                        <td className="text-right whitespace-nowrap">
                          {formatCurrency(t.emdAmount)}
                        </td>
                        <td className="text-right font-semibold whitespace-nowrap">
                          {formatCurrency(t.tenderValue)}
                        </td>
                        <td className="whitespace-nowrap">
                          <div className="text-[11px] text-slate-600">
                            <span className="font-semibold text-slate-500">READY:</span>{" "}
                            {formatDate(t.readyDate)}
                          </div>
                          <div className="text-[11px] text-slate-800 font-medium mt-0.5">
                            <span className="font-semibold text-slate-500">TENDER END DATE:</span>{" "}
                            {formatDate(t.tenderEndDate)}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {renderDaysBadge(t.tenderEndDate)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 max-w-[160px] truncate">
                          {t.readyRemarks || t.remarks || "-"}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <TenderBillReportButton
                              tenderId={t.id}
                              onSelectReport={(sheetId) =>
                                setReportTender({ tender: t, sheetId })
                              }
                            />
                            <Link
                              href={`/tenders?id=${t.id}`}
                              className="inline-flex p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                              title="View Details"
                            >
                              <Eye className="h-4 w-4" />
                            </Link>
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
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          </div>
        )}

        {/* Step-by-step Workflow Action Buttons */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={handleDirectMoveToFill}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#2e7d32] hover:bg-[#236127] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
          >
            <span>
              {submitting
                ? "SENDING..."
                : `SEND TO TENDER FILL FOR ACTION ${
                    selectedIds.length > 0 ? `(${selectedIds.length})` : ""
                  }`}
            </span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <TenderBillReportModal
        isOpen={Boolean(reportTender)}
        onClose={() => setReportTender(null)}
        tenderId={reportTender?.tender?.id}
        initialSheet={reportTender?.sheetId || "A"}
        tenderInfo={reportTender?.tender}
      />
    </DashboardShell>
  );
}

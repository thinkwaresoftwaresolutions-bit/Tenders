"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Clock, Search, Eye, ArrowRight } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  useHubContext,
  matchesHubContext,
} from "@/components/layout/PageContextBar";
import {
  TenderBillReportButton,
  TenderBillReportModal,
} from "@/components/common/TenderBillReportModal";
import { StatusBadge } from "@/components/common/StatusBadge";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import {
  Pagination,
  PageSizeSelect,
  resolvePageSize,
} from "@/components/common/Pagination";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { TENDER_STATUS, USER_ROLES } from "@/constants/tenderConstants";
import {
  subscribeToTenders,
  filterTendersForUser,
  moveTendersToMakeApplication,
  moveTendersToAppSent,
  moveTendersToAmountReceived,
} from "@/services/tenderService";
import { subscribeToBillingRecords } from "@/services/billingService";
import { formatCurrency, formatDate } from "@/utils/formatters";

function OverdueTendersContent() {
  const searchParams = useSearchParams();
  const { userProfile } = useAuth();
  const toast = useToast();
  const hubContext = useHubContext();

  const rawTab = searchParams?.get("tab") || "final-end";
  const activeTab = [
    "final-end",
    "make-application",
    "app-sent",
    "amount-received",
  ].includes(rawTab)
    ? rawTab
    : "final-end";

  const [tenders, setTenders] = useState([]);
  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [page, setPage] = useState(1);
  const [reportItem, setReportItem] = useState(null);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    if (!userProfile) return;
    let tendersLoaded = false;
    let billsLoaded = false;

    const unsubT = subscribeToTenders((list) => {
      setTenders(filterTendersForUser(list, userProfile));
      tendersLoaded = true;
      if (billsLoaded) setLoading(false);
    });

    const unsubB = subscribeToBillingRecords((list) => {
      if (
        userProfile.role === USER_ROLES.ADMIN ||
        userProfile.role === USER_ROLES.MANAGER
      ) {
        setBills(list);
      } else {
        const uid = userProfile.uid || userProfile.id;
        const firms = userProfile.assignedFirmIds || [];
        const depts = userProfile.assignedDepartmentIds || [];
        if (firms.length === 0 && depts.length === 0) {
          setBills(list);
        } else {
          setBills(
            list.filter(
              (b) =>
                b.createdBy === uid ||
                (b.assignedUserIds || []).includes(uid) ||
                firms.includes(b.firmId) ||
                depts.includes(b.departmentId)
            )
          );
        }
      }
      billsLoaded = true;
      if (tendersLoaded) setLoading(false);
    });

    return () => {
      unsubT();
      unsubB();
    };
  }, [userProfile]);

  const activeStatus =
    activeTab === "make-application"
      ? TENDER_STATUS.TENDER_MAKE_APPLICATION
      : activeTab === "app-sent"
      ? TENDER_STATUS.TENDER_APP_SENT
      : activeTab === "amount-received"
      ? TENDER_STATUS.TENDER_AMOUNT_RECEIVED
      : TENDER_STATUS.TENDER_FINAL_END;

  const overdueEntries = useMemo(() => {
    return tenders
      .filter((t) => t.status === activeStatus)
      .map((t) => ({
        rowKey: `tender_${t.id}`,
        tender: t,
        tenderId: t.id,
        uniqueId: t.uniqueId,
        tenderNumber: t.tenderNumber,
        firmName: t.firmName,
        partnerName: t.partnerName || "",
        departmentName: t.departmentName,
        location: t.location || "",
        amount: Number(t.tenderValue || 0),
        startDate: t.tenderStartDate || "",
        endDate: t.tenderEndDate || "",
        finalEndDate: t.tenderFinalEndDate || "",
        makeApplicationDate: t.makeApplicationDate || "",
        appSentDate: t.appSentDate || "",
        amountReceivedDate: t.amountReceivedDate || "",
        status: t.status,
        statusType: "tender",
      }))
      .sort((a, b) =>
        String(b.finalEndDate || b.endDate || "").localeCompare(
          String(a.finalEndDate || a.endDate || "")
        )
      );
  }, [tenders, activeStatus]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return overdueEntries.filter((item) => {
      if (!matchesHubContext(item.tender, hubContext)) return false;
      return (
        !q ||
        (item.uniqueId || "").toLowerCase().includes(q) ||
        (item.tenderNumber || "").toLowerCase().includes(q) ||
        (item.firmName || "").toLowerCase().includes(q) ||
        (item.departmentName || "").toLowerCase().includes(q) ||
        (item.location || "").toLowerCase().includes(q)
      );
    });
  }, [overdueEntries, search, hubContext]);

  const effectivePageSize = resolvePageSize(pageSize, filtered.length);
  const paginated = filtered.slice(
    (page - 1) * effectivePageSize,
    page * effectivePageSize
  );

  const selectedTenders = useMemo(
    () =>
      filtered
        .filter((item) => selectedIds.includes(item.tenderId))
        .map((item) => item.tender),
    [filtered, selectedIds]
  );

  const allVisibleSelected =
    paginated.length > 0 &&
    paginated.every((item) => selectedIds.includes(item.tenderId));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(paginated.map((item) => item.tenderId));
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      const merged = new Set([
        ...selectedIds,
        ...paginated.map((item) => item.tenderId),
      ]);
      setSelectedIds(Array.from(merged));
    }
  };

  const toggleRow = (tenderId) => {
    setSelectedIds((prev) =>
      prev.includes(tenderId)
        ? prev.filter((x) => x !== tenderId)
        : [...prev, tenderId]
    );
  };

  const handleStageTransition = async (action) => {
    if (selectedTenders.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    setSubmitting(true);
    try {
      let count = 0;
      let label = "";
      if (action === "MAKE_APP") {
        count = await moveTendersToMakeApplication(
          selectedTenders,
          {},
          userProfile
        );
        label = "2. Make Application";
      } else if (action === "APP_SENT") {
        count = await moveTendersToAppSent(selectedTenders, {}, userProfile);
        label = "3. Application Department Send";
      } else if (action === "RECEIVED") {
        count = await moveTendersToAmountReceived(
          selectedTenders,
          {},
          userProfile
        );
        label = "4. Amount Received";
      }
      toast.success(`${count} tender(s) moved to ${label}.`);
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to update stage.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardShell>
      <div className="space-y-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative max-w-md flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search Unique ID, Tender No, Firm, Dept, Location..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
          <PageSizeSelect
            value={pageSize}
            onChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
            label="Show Tenders:"
            suffix=""
          />
        </div>

        {loading ? (
          <LoadingSpinner label="Loading 100% End tenders..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Clock}
            title={`No tenders in ${
              activeTab === "make-application"
                ? "2. Make Application"
                : activeTab === "app-sent"
                ? "3. Application Department Send"
                : activeTab === "amount-received"
                ? "4. Amount Received"
                : "1. 100% End Tender"
            }`}
            description="Previous stage se checkbox select karke bhejne par tenders yahan show honge."
          />
        ) : (
          <div className="ledger-table-wrap">
            <div className="overflow-x-auto">
              <table className="ledger-table">
                <thead>
                  <tr className="ledger-num-row">
                    <th className="w-10 text-center">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAll}
                        className="rounded border-slate-500 text-[#0b6e4f]"
                        title="Select All"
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
                  </tr>
                  <tr className="ledger-head-row">
                    <th className="w-10 text-center">Sel</th>
                    <th>SN</th>
                    <th>Unique ID</th>
                    <th>Tender No.</th>
                    <th>Firm &amp; Partner</th>
                    <th>Department &amp; Location</th>
                    <th className="text-right">Amount</th>
                    <th>Dates</th>
                    <th>Stage / Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td />
                    <td>TOTAL</td>
                    <td colSpan={4}>{filtered.length} Tender(s)</td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(
                        filtered.reduce((s, x) => s + Number(x.amount || 0), 0)
                      )}
                    </td>
                    <td colSpan={3} className="text-center">
                      -
                    </td>
                  </tr>
                  {paginated.map((item, idx) => (
                    <tr key={item.rowKey}>
                      <td className="text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(item.tenderId)}
                          onChange={() => toggleRow(item.tenderId)}
                          className="rounded border-slate-300 text-[#0b6e4f]"
                        />
                      </td>
                      <td className="text-slate-500 font-semibold text-center">
                        {filtered.length -
                          ((page - 1) * effectivePageSize + idx)}
                      </td>
                      <td className="font-mono font-semibold text-[#0b6e4f] whitespace-nowrap">
                        <Link
                          href={`/tenders?id=${item.tenderId}`}
                          className="hover:underline"
                        >
                          {item.uniqueId}
                        </Link>
                      </td>
                      <td className="font-medium text-slate-900 whitespace-nowrap">
                        {item.tenderNumber}
                      </td>
                      <td>
                        <div className="font-medium text-slate-800">
                          {item.firmName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.partnerName || "Direct"}
                        </div>
                      </td>
                      <td>
                        <div className="font-semibold text-slate-900">
                          {item.departmentName}
                        </div>
                        {item.location && (
                          <div className="text-[11px] text-slate-500">
                            Loc: {item.location}
                          </div>
                        )}
                      </td>
                      <td className="text-right font-semibold whitespace-nowrap">
                        {formatCurrency(item.amount)}
                      </td>
                      <td className="whitespace-nowrap">
                        <div className="text-[11px] text-slate-600">
                          START: {formatDate(item.startDate)}
                        </div>
                        <div className="text-[11px] font-semibold text-rose-700 mt-0.5">
                          Tender End Date: {formatDate(item.endDate)}
                        </div>
                        {item.finalEndDate && (
                          <div className="text-[10px] font-semibold text-rose-900 mt-0.5">
                            100% END: {formatDate(item.finalEndDate)}
                          </div>
                        )}
                        {item.makeApplicationDate && (
                          <div className="text-[10px] font-semibold text-amber-800 mt-0.5">
                            MAKE APP: {formatDate(item.makeApplicationDate)}
                          </div>
                        )}
                        {item.appSentDate && (
                          <div className="text-[10px] font-semibold text-indigo-800 mt-0.5">
                            DEPT SEND: {formatDate(item.appSentDate)}
                          </div>
                        )}
                        {item.amountReceivedDate && (
                          <div className="text-[10px] font-semibold text-[#065f46] mt-0.5">
                            RECEIVED: {formatDate(item.amountReceivedDate)}
                          </div>
                        )}
                      </td>
                      <td>
                        <StatusBadge
                          status={item.status}
                          type={item.statusType}
                        />
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <TenderBillReportButton
                            tenderId={item.tenderId}
                            onSelectReport={(sheetId) =>
                              setReportItem({ item, sheetId })
                            }
                          />
                          <Link
                            href={`/tenders?id=${item.tenderId}`}
                            className="inline-flex p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                            title="View Details"
                          >
                            <Eye className="h-4 w-4" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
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

        {activeTab !== "amount-received" && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center gap-2.5">
            {activeTab === "final-end" && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleStageTransition("MAKE_APP")}
                className="inline-flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
              >
                <span>
                  SEND TO MAKE APPLICATION{" "}
                  {selectedTenders.length > 0
                    ? `(${selectedTenders.length})`
                    : ""}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            {activeTab === "make-application" && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleStageTransition("APP_SENT")}
                className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
              >
                <span>
                  SEND TO APPLICATION DEPARTMENT SEND{" "}
                  {selectedTenders.length > 0
                    ? `(${selectedTenders.length})`
                    : ""}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            {activeTab === "app-sent" && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleStageTransition("RECEIVED")}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
              >
                <span>
                  SEND TO AMOUNT RECEIVED{" "}
                  {selectedTenders.length > 0
                    ? `(${selectedTenders.length})`
                    : ""}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>

      <TenderBillReportModal
        isOpen={Boolean(reportItem)}
        onClose={() => setReportItem(null)}
        tenderId={reportItem?.item?.tenderId}
        initialSheet={reportItem?.sheetId || "A"}
        tenderInfo={
          reportItem?.item?.tender ||
          (reportItem?.item
            ? {
                uniqueId: reportItem.item.uniqueId,
                tenderNumber: reportItem.item.tenderNumber,
                firmName: reportItem.item.firmName,
                partnerName: reportItem.item.partnerName,
                departmentName: reportItem.item.departmentName,
                tenderValue: reportItem.item.amount,
                tenderEndDate: reportItem.item.endDate,
              }
            : null)
        }
        bills={bills}
      />
    </DashboardShell>
  );
}

export default function OverdueTendersPage() {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading 100% End stages..." />}>
      <OverdueTendersContent />
    </Suspense>
  );
}

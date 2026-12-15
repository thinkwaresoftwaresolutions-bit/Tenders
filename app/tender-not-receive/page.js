"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { XCircle, Search, Eye, ArrowRight } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  useHubContext,
  matchesHubContext,
} from "@/components/layout/PageContextBar";
import { StatusBadge } from "@/components/common/StatusBadge";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Pagination, resolvePageSize } from "@/components/common/Pagination";
import {
  TenderBillReportButton,
  TenderBillReportModal,
} from "@/components/common/TenderBillReportModal";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { EMD_STATUS, TENDER_STATUS } from "@/constants/tenderConstants";
import { subscribeToTenders, filterTendersForUser } from "@/services/tenderService";
import {
  subscribeToEmdRecords,
  createEmdRecordForTender,
  markEmdAsSent,
} from "@/services/emdService";
import { formatCurrency, formatDate, getTodayISO } from "@/utils/formatters";

export default function TenderNotReceivePage() {
  const { userProfile } = useAuth();
  const toast = useToast();
  const hubContext = useHubContext();

  const [tenders, setTenders] = useState([]);
  const [emdRecords, setEmdRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [reportTender, setReportTender] = useState(null);
  const [page, setPage] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    if (!userProfile) return;
    const unsubTenders = subscribeToTenders((list) => {
      setTenders(filterTendersForUser(list, userProfile));
      setLoading(false);
    }, TENDER_STATUS.TENDER_NOT_RECEIVE);
    const unsubEmd = subscribeToEmdRecords(setEmdRecords);
    return () => {
      unsubTenders();
      unsubEmd();
    };
  }, [userProfile]);

  const emdByTender = useMemo(() => {
    const map = {};
    emdRecords.forEach((e) => {
      map[e.tenderId] = e;
    });
    return map;
  }, [emdRecords]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenders.filter((t) => {
      if (!matchesHubContext(t, hubContext)) return false;
      return (
        !q ||
        (t.uniqueId || "").toLowerCase().includes(q) ||
        (t.tenderNumber || "").toLowerCase().includes(q) ||
        (t.firmName || "").toLowerCase().includes(q) ||
        (t.departmentName || "").toLowerCase().includes(q) ||
        (t.workTypeName || "").toLowerCase().includes(q) ||
        (t.location || "").toLowerCase().includes(q)
      );
    });
  }, [tenders, search, hubContext]);

  const effectivePageSize = resolvePageSize(pageSize, filtered.length);
  const paginated = filtered.slice(
    (page - 1) * effectivePageSize,
    page * effectivePageSize
  );

  const selectedTenders = useMemo(
    () => tenders.filter((t) => selectedIds.includes(t.id)),
    [tenders, selectedIds]
  );

  const handleDirectSendToEmdDept = async () => {
    if (selectedTenders.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    setSubmitting(true);
    try {
      const today = getTodayISO();
      for (const tender of selectedTenders) {
        let emd = emdByTender[tender.id];
        if (!emd) {
          emd = await createEmdRecordForTender(tender, userProfile);
        }
        if (emd.status === EMD_STATUS.EMD_PENDING) {
          await markEmdAsSent(
            emd,
            {
              applicationDate: today,
              applicationRefNumber:
                emd.applicationRefNumber || tender.tenderNumber || tender.uniqueId,
              remarks: "Sent from Tender Fight (Not Award)",
            },
            null,
            userProfile
          );
        }
      }
      toast.success(
        `${selectedTenders.length} tender(s) sent to EMD Application Send Department.`
      );
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to send to EMD Application Send Dept.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardShell>
      <div className="space-y-5">
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="relative max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search Unique ID, Tender No, Firm, Dept, Location..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading tenders..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={XCircle}
            title="No tenders in Tender Fight (Not Award)"
            description="Tenders marked as Tender Fight (Not Award) from Tender Fill appear here automatically."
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
                        checked={
                          paginated.length > 0 &&
                          paginated.every((t) => selectedIds.includes(t.id))
                        }
                        onChange={() => {
                          if (paginated.every((t) => selectedIds.includes(t.id))) {
                            setSelectedIds([]);
                          } else {
                            setSelectedIds(paginated.map((t) => t.id));
                          }
                        }}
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
                    <th className="text-right">Tender Value</th>
                    <th className="text-right">EMD Amount</th>
                    <th>Result Date</th>
                    <th>Result Remarks</th>
                    <th>EMD Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td></td>
                    <td>TOTAL</td>
                    <td colSpan={4}>
                      {filtered.length} Tender(s) Not Awarded
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(filtered.reduce((s, x) => s + Number(x.tenderValue || 0), 0))}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(filtered.reduce((s, x) => s + Number(x.emdAmount || 0), 0))}
                    </td>
                    <td colSpan={4} className="text-center">-</td>
                  </tr>
                  {paginated.map((t, idx) => {
                    const emd = emdByTender[t.id];
                    return (
                      <tr key={t.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(t.id)}
                            onChange={() =>
                              setSelectedIds((prev) =>
                                prev.includes(t.id)
                                  ? prev.filter((x) => x !== t.id)
                                  : [...prev, t.id]
                              )
                            }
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
                            Loc: {t.location || "-"}
                          </div>
                        </td>
                        <td className="text-right font-semibold whitespace-nowrap">
                          {formatCurrency(t.tenderValue)}
                        </td>
                        <td className="text-right font-semibold text-[#0b6e4f] whitespace-nowrap">
                          {formatCurrency(t.emdAmount)}
                        </td>
                        <td className="whitespace-nowrap">
                          {formatDate(t.resultDate)}
                        </td>
                        <td className="text-slate-600 max-w-[160px] truncate">
                          {t.resultRemarks || "-"}
                        </td>
                        <td>
                          <StatusBadge
                            status={emd?.status || EMD_STATUS.EMD_PENDING}
                            type="emd"
                          />
                        </td>
                        <td className="text-right whitespace-nowrap">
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
                              title="View Tender"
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

        {/* Workflow Action Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={submitting}
            onClick={handleDirectSendToEmdDept}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#2e7d32] hover:bg-[#236127] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
          >
            <span>
              {submitting
                ? "SENDING..."
                : `SEND TO EMD APPLICATION SEND DEPT ${
                    selectedTenders.length > 0 ? `(${selectedTenders.length})` : ""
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

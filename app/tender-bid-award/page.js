"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Award, Search, Eye, ArrowRight } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  useHubContext,
  matchesHubContext,
} from "@/components/layout/PageContextBar";
import { TenderResultModal } from "@/components/forms/TenderResultModal";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Pagination, resolvePageSize } from "@/components/common/Pagination";
import {
  TenderBillReportButton,
  TenderBillReportModal,
} from "@/components/common/TenderBillReportModal";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { TENDER_STATUS } from "@/constants/tenderConstants";
import {
  subscribeToTenders,
  filterTendersForUser,
} from "@/services/tenderService";
import { formatCurrency, formatDate } from "@/utils/formatters";

export default function TenderBidAwardPage() {
  const { userProfile } = useAuth();
  const toast = useToast();
  const hubContext = useHubContext();

  const [tenders, setTenders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [reportTender, setReportTender] = useState(null);
  const [resultModal, setResultModal] = useState({ type: null, tenders: [] });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    if (!userProfile) return;
    const unsub = subscribeToTenders((list) => {
      setTenders(filterTendersForUser(list, userProfile));
      setLoading(false);
    }, TENDER_STATUS.TENDER_BID_AWARD);
    return () => unsub();
  }, [userProfile]);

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

  const selectedTenders = useMemo(
    () => tenders.filter((t) => selectedIds.includes(t.id)),
    [tenders, selectedIds]
  );

  const effectivePageSize = resolvePageSize(pageSize, filtered.length);
  const paginated = filtered.slice(
    (page - 1) * effectivePageSize,
    page * effectivePageSize
  );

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
          <LoadingSpinner label="Loading Bid Award tenders..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Award}
            title="No tenders in Tender Fight (Bid Award)"
            description="Financial (Open) ya Tender Fill se 'Send to Tender Fight (Bid Award)' par click karne par tenders yahan show honge."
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
                          if (
                            paginated.every((t) => selectedIds.includes(t.id))
                          ) {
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
                  </tr>
                  <tr className="ledger-head-row">
                    <th></th>
                    <th>SN</th>
                    <th>Unique ID</th>
                    <th>Tender No.</th>
                    <th>Firm &amp; Partner</th>
                    <th>Location, Dept &amp; Work Type</th>
                    <th className="text-right">Tender Value</th>
                    <th className="text-right">EMD</th>
                    <th>Award / Fill Date</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td></td>
                    <td>TOTAL</td>
                    <td colSpan={4}>
                      {filtered.length} Tender(s) Awarded
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(
                        filtered.reduce(
                          (s, x) => s + Number(x.tenderValue || 0),
                          0
                        )
                      )}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(
                        filtered.reduce(
                          (s, x) => s + Number(x.emdAmount || 0),
                          0
                        )
                      )}
                    </td>
                    <td colSpan={2} className="text-center">
                      -
                    </td>
                  </tr>
                  {paginated.map((t, idx) => (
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
                        <Link
                          href={`/tenders?id=${t.id}`}
                          className="hover:underline"
                        >
                          {t.uniqueId}
                        </Link>
                      </td>
                      <td className="font-medium text-slate-900 whitespace-nowrap">
                        {t.tenderNumber}
                      </td>
                      <td>
                        <div className="font-semibold text-slate-900">
                          {t.firmName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {t.partnerName || "Direct"}
                        </div>
                      </td>
                      <td>
                        <div className="font-semibold text-slate-900">
                          {t.departmentName}
                        </div>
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
                      <td className="text-right whitespace-nowrap">
                        {formatCurrency(t.emdAmount)}
                      </td>
                      <td className="whitespace-nowrap">
                        <div className="text-[11px] text-slate-700 font-medium">
                          {formatDate(t.resultDate || t.fillingDate)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <TenderBillReportButton
                            tenderId={t.id}
                            onSelectReport={(sheetId) =>
                              setReportTender({ tender: t, sheetId })
                            }
                          />
                          <Link
                            href={`/tenders?id=${t.id}`}
                            className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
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

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (selectedTenders.length === 0) {
                toast.error("Please select at least one tender checkbox first.");
                return;
              }
              setResultModal({ type: "WIN", tenders: selectedTenders });
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#2e7d32] hover:bg-[#236127] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors"
          >
            <span>
              SEND TO TENDER RUN{" "}
              {selectedTenders.length > 0 ? `(${selectedTenders.length})` : ""}
            </span>
            <ArrowRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (selectedTenders.length === 0) {
                toast.error("Please select at least one tender checkbox first.");
                return;
              }
              setResultModal({ type: "LOST", tenders: selectedTenders });
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors"
          >
            <span>
              SEND TO TENDER FIGHT (NOT AWARD){" "}
              {selectedTenders.length > 0 ? `(${selectedTenders.length})` : ""}
            </span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <TenderResultModal
        type={resultModal.type}
        tenders={resultModal.tenders}
        onClose={() => setResultModal({ type: null, tenders: [] })}
        onSuccess={() => setSelectedIds([])}
      />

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

"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { HardHat, Search, Play, Eye, Calendar, Users } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  useHubContext,
  matchesHubContext,
} from "@/components/layout/PageContextBar";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import {
  Pagination,
  PageSizeSelect,
  resolvePageSize,
} from "@/components/common/Pagination";
import { useAuth } from "@/contexts/AuthContext";
import { BILL_STATUS, USER_ROLES } from "@/constants/tenderConstants";
import { subscribeToBillingRecords } from "@/services/billingService";
import { subscribeToTenders } from "@/services/tenderService";
import {
  isLabourPfApplicable,
  subscribeToLabourRecords,
} from "@/services/labourService";
import { formatMonthLabel, getCurrentMonthKey } from "@/utils/formatters";

function LabourRecordsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { userProfile } = useAuth();
  const hubContext = useHubContext();

  const monthParam = searchParams?.get("month") || "";

  const [bills, setBills] = useState([]);
  const [tenderMap, setTenderMap] = useState({});
  const [labourRecords, setLabourRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedLabourFilter, setSelectedLabourFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    if (!userProfile) return;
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
      setLoading(false);
    });
    const unsubT = subscribeToTenders((list) => {
      const map = {};
      list.forEach((t) => {
        map[t.id] = t;
      });
      setTenderMap(map);
    });
    const unsubL = subscribeToLabourRecords((list) => {
      setLabourRecords(list);
    });
    return () => {
      unsubB();
      unsubT();
      unsubL();
    };
  }, [userProfile]);

  // All entries that have been sent from 26 Report to Current Bill & Labour Record
  const scopedSentBills = useMemo(
    () =>
      bills.filter(
        (b) =>
          b.status !== BILL_STATUS.BILL_PENDING &&
          matchesHubContext(b, hubContext)
      ),
    [bills, hubContext]
  );

  const effectiveLabourMonth = useMemo(() => {
    if (monthParam === "ALL") return "";
    if (monthParam) return monthParam;
    const curr = getCurrentMonthKey();
    const months = Array.from(
      new Set(
        scopedSentBills
          .map((b) => b.billingMonth)
          .filter((mk) => mk && /^\d{4}-\d{2}$/.test(mk))
      )
    ).sort((a, b) => a.localeCompare(b));
    if (months.includes(curr)) return curr;
    return months[0] || "";
  }, [monthParam, scopedSentBills]);

  const labourStatsByTender = useMemo(() => {
    const map = {};
    labourRecords.forEach((r) => {
      if (!r.tenderId) return;
      if (!map[r.tenderId]) {
        map[r.tenderId] = { total: 0, pf: 0, nonPf: 0 };
      }
      map[r.tenderId].total += 1;
      if (isLabourPfApplicable(r)) {
        map[r.tenderId].pf += 1;
      } else {
        map[r.tenderId].nonPf += 1;
      }
    });
    return map;
  }, [labourRecords]);

  const monthScopedBills = useMemo(() => {
    if (!effectiveLabourMonth) return scopedSentBills;
    return scopedSentBills.filter((b) => b.billingMonth === effectiveLabourMonth);
  }, [scopedSentBills, effectiveLabourMonth]);

  const labourAddedOptions = useMemo(() => {
    const seen = new Set();
    const list = [];
    monthScopedBills.forEach((b) => {
      const stats = labourStatsByTender[b.tenderId];
      const count = stats?.total || 0;
      if (count <= 0 || seen.has(b.tenderId)) return;
      seen.add(b.tenderId);
      const linked = tenderMap[b.tenderId];
      const dept = b.departmentName || linked?.departmentName || "-";
      const loc = b.location || linked?.location || "";
      list.push({
        tenderId: b.tenderId,
        tenderUniqueId: b.tenderUniqueId || "-",
        dept,
        loc,
        count,
        pf: stats.pf,
        nonPf: stats.nonPf,
      });
    });
    return list.sort((a, b) =>
      String(a.tenderUniqueId || "").localeCompare(
        String(b.tenderUniqueId || ""),
        undefined,
        { numeric: true, sensitivity: "base" }
      )
    );
  }, [monthScopedBills, labourStatsByTender, tenderMap]);

  const effectiveLabourFilter =
    selectedLabourFilter === "ALL" ||
    selectedLabourFilter === "ADDED" ||
    labourAddedOptions.some((o) => o.tenderId === selectedLabourFilter)
      ? selectedLabourFilter
      : "ALL";

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthScopedBills
      .filter((b) => {
        if (effectiveLabourFilter === "ADDED") {
          if ((labourStatsByTender[b.tenderId]?.total || 0) <= 0) return false;
        } else if (effectiveLabourFilter !== "ALL") {
          if (b.tenderId !== effectiveLabourFilter) return false;
        }
        if (!q) return true;
        const linked = tenderMap[b.tenderId];
        return (
          (b.tenderUniqueId || "").toLowerCase().includes(q) ||
          (b.tenderNumber || "").toLowerCase().includes(q) ||
          (b.firmName || "").toLowerCase().includes(q) ||
          (b.partnerName || "").toLowerCase().includes(q) ||
          (b.location || linked?.location || "").toLowerCase().includes(q) ||
          (b.workTypeName || linked?.workTypeName || "").toLowerCase().includes(q) ||
          (b.departmentName || linked?.departmentName || "").toLowerCase().includes(q) ||
          (b.billingMonthLabel || formatMonthLabel(b.billingMonth))
            .toLowerCase()
            .includes(q)
        );
      })
      .slice()
      .sort((a, b) => {
        const monthCmp = (b.billingMonth || "").localeCompare(
          a.billingMonth || ""
        );
        if (monthCmp !== 0) return monthCmp;
        return String(b.tenderUniqueId || "").localeCompare(
          String(a.tenderUniqueId || ""),
          undefined,
          { numeric: true, sensitivity: "base" }
        );
      });
  }, [monthScopedBills, effectiveLabourFilter, labourStatsByTender, search, tenderMap]);

  const totalFilteredStats = useMemo(
    () =>
      filtered.reduce(
        (acc, b) => {
          const st = labourStatsByTender[b.tenderId];
          if (st) {
            acc.total += st.total;
            acc.pf += st.pf;
            acc.nonPf += st.nonPf;
          }
          return acc;
        },
        { total: 0, pf: 0, nonPf: 0 }
      ),
    [filtered, labourStatsByTender]
  );

  const effectivePageSize = resolvePageSize(pageSize, filtered.length);
  const paginated = filtered.slice(
    (page - 1) * effectivePageSize,
    page * effectivePageSize
  );

  const handleLabourWorkStart = (bill) => {
    const monthQuery = bill.billingMonth ? `&month=${bill.billingMonth}` : "";
    router.push(
      `/labour-records/work?tenderId=${bill.tenderId}${monthQuery}&tab=joining`
    );
  };

  return (
    <DashboardShell>
      <div className="space-y-4">
        {/* Search, Labour Added Dropdown & Pagination Bar */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
            <div className="relative flex-1 max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search Unique ID, Month, Firm, Partner, Location, Work Type, Dept..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#063b2b] whitespace-nowrap">
                <Users className="h-3.5 w-3.5 text-[#0b6e4f]" />
                Labour Added:
              </span>
              <select
                value={effectiveLabourFilter}
                onChange={(e) => {
                  setSelectedLabourFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2 text-xs font-semibold text-slate-800 bg-emerald-50/70 border border-emerald-300 rounded-lg focus:outline-none focus:border-[#0b6e4f] max-w-xs sm:max-w-sm cursor-pointer"
              >
                <option value="ALL">
                  All Tenders ({monthScopedBills.length})
                </option>
                <option value="ADDED">
                  Only Labour Added ({labourAddedOptions.length})
                </option>
                {labourAddedOptions.map((opt, idx) => {
                  const deptLabel =
                    opt.dept.length > 32
                      ? `${opt.dept.slice(0, 32)}...`
                      : opt.dept;
                  return (
                    <option key={opt.tenderId} value={opt.tenderId}>
                      {idx + 1}. {opt.tenderUniqueId} - {deptLabel}
                      {opt.loc ? ` (${opt.loc})` : ""} [{opt.count} Labour | PF:{opt.pf} Non-PF:{opt.nonPf}]
                    </option>
                  );
                })}
              </select>
            </div>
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

        {/* Tenders Table */}
        {loading ? (
          <LoadingSpinner label="Loading month-wise tenders for labour record..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={HardHat}
            title="No related tenders found"
            description="26 Report All Month se 'Send to Current Bill & Labour Record' karne ke baad tenders yahan month-wise show honge."
          />
        ) : (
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
                    <th>5</th>
                    <th className="text-center">6</th>
                    <th className="text-right">7</th>
                  </tr>
                  <tr className="ledger-head-row">
                    <th className="text-center">SN</th>
                    <th>Unique ID</th>
                    <th>Month</th>
                    <th>Firm</th>
                    <th>Partner</th>
                    <th>Location, Dept &amp; Work Type</th>
                    <th className="text-center">Total Labour</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td className="text-center">TOTAL</td>
                    <td colSpan={5}>{filtered.length} Tender(s)</td>
                    <td className="text-center whitespace-nowrap">
                      <div>{totalFilteredStats.total} Labour</div>
                      <div className="text-[10px] font-bold text-[#063b2b]">
                        PF: {totalFilteredStats.pf} • Non-PF: {totalFilteredStats.nonPf}
                      </div>
                    </td>
                    <td />
                  </tr>
                  {paginated.map((b, idx) => {
                    const linked = tenderMap[b.tenderId];
                    const monthLabel =
                      b.billingMonthLabel &&
                      !/^\d{4}-\d{2}$/.test(b.billingMonthLabel)
                        ? b.billingMonthLabel
                        : formatMonthLabel(b.billingMonth);
                    return (
                      <tr key={b.id}>
                        <td className="text-center font-semibold text-slate-600">
                          {filtered.length - ((page - 1) * effectivePageSize + idx)}
                        </td>
                        <td className="whitespace-nowrap">
                          <Link
                            href={`/tenders?id=${b.tenderId}`}
                            className="font-mono font-bold text-[#0b6e4f] hover:underline"
                          >
                            {b.tenderUniqueId || "-"}
                          </Link>
                        </td>
                        <td className="whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-[#063b2b] border border-emerald-200 text-[11px] font-semibold">
                            <Calendar className="h-3 w-3 text-[#0b6e4f]" />
                            {monthLabel}
                          </span>
                        </td>
                        <td className="font-semibold text-slate-900">
                          {b.firmName || "-"}
                        </td>
                        <td className="text-slate-700 font-medium">
                          {b.partnerName || "Direct"}
                        </td>
                        <td>
                          <div className="font-semibold text-slate-900">
                            {b.departmentName || linked?.departmentName || "-"}
                          </div>
                          <div className="text-[11px] text-[#0b6e4f] font-medium">
                            {b.workTypeName || linked?.workTypeName || "-"}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Loc: {b.location || linked?.location || "-"}
                          </div>
                        </td>
                        <td className="text-center whitespace-nowrap">
                          {(labourStatsByTender[b.tenderId]?.total || 0) > 0 ? (
                            <div className="inline-flex flex-col items-center gap-1">
                              <span
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#063b2b] border border-emerald-300 text-[11px] font-bold"
                                title="Total Added Labour"
                              >
                                <Users className="h-3 w-3 text-[#0b6e4f]" />
                                {labourStatsByTender[b.tenderId].total} Labour
                              </span>
                              <div className="flex items-center gap-1 text-[10px] font-bold">
                                <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                                  PF: {labourStatsByTender[b.tenderId].pf}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-300">
                                  Non-PF: {labourStatsByTender[b.tenderId].nonPf}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 font-medium">
                              -
                            </span>
                          )}
                        </td>
                        <td className="text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Link
                              href={`/tenders?id=${b.tenderId}`}
                              className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                              title="View Tender Details"
                            >
                              <Eye className="h-4 w-4" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleLabourWorkStart(b)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
                            >
                              <Play className="h-3.5 w-3.5" />
                              <span>Labour Work Start</span>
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

export default function LabourRecordsPage() {
  return (
    <Suspense
      fallback={<LoadingSpinner label="Loading labour record module..." />}
    >
      <LabourRecordsContent />
    </Suspense>
  );
}

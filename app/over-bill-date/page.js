"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Calendar,
  Search,
  Eye,
  ArrowRight,
} from "lucide-react";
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
import { BILL_STATUS, USER_ROLES } from "@/constants/tenderConstants";
import { subscribeToTenders, filterTendersForUser } from "@/services/tenderService";
import { subscribeToBillingRecords } from "@/services/billingService";
import {
  formatCurrency,
  formatDate,
  getTodayISO,
} from "@/utils/formatters";
import { getOverBillDateEntries } from "@/utils/billDateUtils";

export default function TenderOverBillDatePage() {
  const { userProfile } = useAuth();
  const hubContext = useHubContext();

  const [tenders, setTenders] = useState([]);
  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reportItem, setReportItem] = useState(null);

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

  const entries = useMemo(() => {
    const scopedTenders = tenders.filter((t) => matchesHubContext(t, hubContext));
    const scopedBills = bills.filter((b) => matchesHubContext(b, hubContext));
    return getOverBillDateEntries(scopedTenders, scopedBills, getTodayISO());
  }, [tenders, bills, hubContext]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((item) => {
      if (!q) return true;
      return (
        (item.uniqueId || "").toLowerCase().includes(q) ||
        (item.tenderNumber || "").toLowerCase().includes(q) ||
        (item.firmName || "").toLowerCase().includes(q) ||
        (item.departmentName || "").toLowerCase().includes(q) ||
        (item.workTypeName || "").toLowerCase().includes(q) ||
        (item.location || "").toLowerCase().includes(q) ||
        (item.billingMonthLabel || "").toLowerCase().includes(q) ||
        (item.billDateRule || "").toLowerCase().includes(q)
      );
    });
  }, [entries, search]);

  const effectivePageSize = resolvePageSize(pageSize, filtered.length);
  const paginated = filtered.slice(
    (page - 1) * effectivePageSize,
    page * effectivePageSize
  );

  const getStageTargetHref = (item) => {
    if (item.sourceType === "TENDER") return "/tender-receive";
    const st = item.bill?.status;
    if (st === BILL_STATUS.BILL_PENDING) return `/bills?month=${item.billingMonth}`;
    if (st === BILL_STATUS.BILL_NOT_READY || st === BILL_STATUS.BILL_CURRENT) {
      return "/bills?tab=not-ready";
    }
    if (st === BILL_STATUS.BILL_PROCESS) return "/bills?tab=process";
    if (st === BILL_STATUS.BILL_HOLD) return "/bills?tab=hold";
    if (st === BILL_STATUS.BILL_SUPERVISOR) return "/bills?tab=supervisor";
    return "/bills?tab=not-ready";
  };

  return (
    <DashboardShell>
      <div className="space-y-4">
        {/* Rule Notice & Summary */}
        <div className="bg-gradient-to-r from-rose-50 via-amber-50/70 to-white border border-rose-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-700">
              <p className="font-bold text-rose-900">
                View Bill Time Limit Cross Report (Bill Date Window Crossed)
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Jaise <strong>Bill Date: 25-7</strong> ka matlab bill amount har mahine ki{" "}
                <strong>25</strong> tarikh se agle mahine ki <strong>7</strong> tarikh tk dal jani chahiye. Date cross hone tk Bill Amount nahi dalne par tender automatically yahan show hota hai; Process se Hold me bhejte time Bill Amount dalte hi woh yahan se hat jata hai.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-xs">
              <span className="text-slate-500">Over Bill Date:</span>{" "}
              <span className="font-bold text-rose-700">{filtered.length}</span>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-white border border-emerald-200 text-xs">
              <span className="text-slate-500">Total Value:</span>{" "}
              <span className="font-bold text-[#065f46]">
                {formatCurrency(
                  filtered.reduce((s, x) => s + Number(x.tenderValue || 0), 0)
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Search & Page Size */}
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
              placeholder="Search Unique ID, Tender No, Firm, Dept, Location, Bill Date..."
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
          <LoadingSpinner label="Checking over bill date tenders..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={AlertTriangle}
            title="No Bill Time Limit Cross Report Entries"
            description="Sabhi tenders ki Bill Amount date ke andar dal chuki hai ya koi bill date cross nahi hui hai."
          />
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
                  </tr>
                  <tr className="ledger-head-row">
                    <th>SN</th>
                    <th>Unique ID</th>
                    <th>Tender No.</th>
                    <th>Firm &amp; Partner</th>
                    <th>Location, Dept &amp; Work Type</th>
                    <th>Bill Month</th>
                    <th>Bill Date &amp; Due Window</th>
                    <th className="text-right">Tender Value</th>
                    <th>Current Stage</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td>TOTAL</td>
                    <td colSpan={6}>
                      {filtered.length} Over Bill Date Entry(s)
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(
                        filtered.reduce(
                          (s, x) => s + Number(x.tenderValue || 0),
                          0
                        )
                      )}
                    </td>
                    <td colSpan={2} className="text-center">
                      -
                    </td>
                  </tr>
                  {paginated.map((item, idx) => (
                    <tr key={item.rowKey}>
                      <td className="text-slate-500 font-semibold text-center">
                        {filtered.length - ((page - 1) * effectivePageSize + idx)}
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
                        <div className="text-[11px] text-[#0b6e4f] font-medium">
                          {item.workTypeName || "-"}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Loc: {item.location || "-"}
                        </div>
                      </td>
                      <td className="whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-[#063b2b] border border-emerald-200 text-[11px] font-semibold">
                          <Calendar className="h-3 w-3 text-[#0b6e4f]" />
                          {item.billingMonthLabel}
                        </span>
                      </td>
                      <td className="whitespace-nowrap">
                        <div className="text-[11px] font-bold text-indigo-800">
                          Bill Date: {item.billDateRule}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          {formatDate(item.windowStartDate)} –{" "}
                          {formatDate(item.windowEndDate)}
                        </div>
                        <span className="inline-flex mt-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                          Over Bill Date: {item.daysOverdue}d late
                        </span>
                      </td>
                      <td className="text-right font-semibold whitespace-nowrap">
                        {formatCurrency(item.tenderValue)}
                      </td>
                      <td className="whitespace-nowrap">
                        <StatusBadge
                          status={item.status}
                          type={item.statusType}
                        />
                        {item.sourceType === "TENDER" && (
                          <div className="text-[10px] font-semibold text-amber-700 mt-1">
                            26 Report me nahi bheja
                          </div>
                        )}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Link
                            href={getStageTargetHref(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors"
                            title="Open stage to process bill"
                          >
                            <span>Process Bill</span>
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                          <TenderBillReportButton
                            tenderId={item.tenderId}
                            billingMonth={item.billingMonth || ""}
                            onSelectReport={(sheetId) =>
                              setReportItem({ item, sheetId })
                            }
                          />
                          <Link
                            href={`/tenders?id=${item.tenderId}`}
                            className="inline-flex p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                            title="View Tender Details"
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
      </div>

      <TenderBillReportModal
        isOpen={Boolean(reportItem)}
        onClose={() => setReportItem(null)}
        tenderId={reportItem?.item?.tenderId}
        initialSheet={reportItem?.sheetId || "A"}
        defaultMonth={reportItem?.item?.billingMonth || ""}
        tenderInfo={reportItem?.item?.tender || null}
        bills={bills}
      />
    </DashboardShell>
  );
}
